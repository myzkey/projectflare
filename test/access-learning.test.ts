import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import worker from "../packages/cloudflare/src";
import type { Env } from "../packages/cloudflare/src/infrastructure/cloudflare/env";
import { clearAccessKeyCache } from "../packages/cloudflare/src/infrastructure/cloudflare/identity/access-jwt";
import { createTestDatabase, type TestDatabase, testDialects } from "./support/databases";

const encode = (value: unknown) => Buffer.from(JSON.stringify(value)).toString("base64url");

/** An Access team with its own signing key, serving it at /cdn-cgi/access/certs. */
async function accessTeam(teamDomain: string, audience: string) {
  const pair = (await crypto.subtle.generateKey(
    { name: "RSASSA-PKCS1-v1_5", modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: "SHA-256" },
    true,
    ["sign", "verify"],
  )) as CryptoKeyPair;
  const kid = `key_${teamDomain}`;
  const jwk = { ...(await crypto.subtle.exportKey("jwk", pair.publicKey)), kid };
  const token = async (email: string, claims: Record<string, unknown> = {}) => {
    const unsigned = `${encode({ alg: "RS256", kid })}.${encode({
      aud: [audience],
      iss: `https://${teamDomain}`,
      exp: Math.floor(Date.now() / 1000) + 600,
      email,
      ...claims,
    })}`;
    const signature = await crypto.subtle.sign(
      "RSASSA-PKCS1-v1_5",
      pair.privateKey,
      new TextEncoder().encode(unsigned),
    );
    return `${unsigned}.${Buffer.from(signature).toString("base64url")}`;
  };
  return { teamDomain, audience, jwk, token };
}

describe.each(testDialects)("the Access application without its variables on %s", (dialect) => {
  let db: TestDatabase;
  let env: Env;
  let team: Awaited<ReturnType<typeof accessTeam>>;
  let other: Awaited<ReturnType<typeof accessTeam>>;
  let fetched: string[];

  const me = (token?: string) =>
    worker.fetch(
      new Request("http://pf.test/api/me", { headers: token ? { "Cf-Access-Jwt-Assertion": token } : {} }),
      env,
    );
  const health = async () =>
    ((await (await worker.fetch(new Request("http://pf.test/api/health"), env)).json()) as { access: string }).access;
  const learned = () =>
    db.get<Record<string, string>>("SELECT team_domain, audience, learned_by_email FROM access_settings");

  beforeEach(async () => {
    clearAccessKeyCache();
    team = await accessTeam("acme.cloudflareaccess.com", "aud_acme");
    other = await accessTeam("evil.cloudflareaccess.com", "aud_evil");
    fetched = [];
    vi.stubGlobal("fetch", async (url: string) => {
      fetched.push(url);
      const found = [team, other].find((candidate) => url === `https://${candidate.teamDomain}/cdn-cgi/access/certs`);
      return found ? Response.json({ keys: [found.jwk] }) : new Response("not found", { status: 404 });
    });
    db = await createTestDatabase(dialect);
    // A fresh deploy: no Access variables, headers not trusted.
    env = { ...db.env, ACCESS_TRUST_HEADERS: undefined } as Env;
  });
  afterEach(() => vi.unstubAllGlobals());

  it("learns nothing from the first sign-in, so a stranger's own Access team cannot claim the Worker", async () => {
    expect(await health()).toBe("unconfigured");
    // Whoever reaches the Worker first, with a valid token of an Access team of their own.
    const intruder = await me(await other.token("intruder@evil.test"));
    expect(intruder.status).toBe(401);
    await expect(intruder.json()).resolves.toMatchObject({ error: "access_not_configured" });
    const owner = await me(await team.token("owner@acme.test"));
    expect(owner.status).toBe(401);
    await expect(owner.json()).resolves.toMatchObject({ error: "access_not_configured" });
    // The issuer a token names is not even asked for its keys.
    expect(fetched).toEqual([]);
    await expect(learned()).resolves.toBeUndefined();
    expect(await db.all("SELECT role FROM workspace_members")).toEqual([]);
    expect(await health()).toBe("unconfigured");
  });

  it("accepts only the tokens of an application an earlier version recorded", async () => {
    await db.exec(
      "INSERT INTO access_settings (id, team_domain, audience, learned_by_email, learned_at) " +
        "VALUES ('default', 'acme.cloudflareaccess.com', 'aud_acme', 'owner@acme.test', '2026-01-01T00:00:00.000Z');",
    );
    expect(await health()).toBe("learned");
    const first = await me(await team.token("owner@acme.test"));
    expect(first.status).toBe(200);
    await expect(first.json()).resolves.toMatchObject({ email: "owner@acme.test" });
    expect(await db.get("SELECT role FROM workspace_members")).toEqual({ role: "owner" });

    expect((await me(await team.token("second@acme.test"))).status).toBe(200);
    const foreign = await me(await other.token("intruder@evil.test"));
    expect(foreign.status).toBe(401);
    await expect(foreign.json()).resolves.toMatchObject({ error: "unauthenticated" });
    expect((await me(await team.token("x@acme.test", { aud: ["aud_other_app"] }))).status).toBe(401);
    expect((await me()).status).toBe(401);
  });

  it("learns nothing from a token whose signature does not verify", async () => {
    // Another team's key, under a payload that claims to come from acme.
    const [header, , signature] = (await other.token("intruder@evil.test")).split(".");
    const payload = encode({
      aud: ["aud_acme"],
      iss: "https://acme.cloudflareaccess.com",
      exp: Math.floor(Date.now() / 1000) + 600,
      email: "intruder@evil.test",
    });
    const forged = `${header}.${payload}.${signature}`;
    const response = await me(forged);
    expect(response.status).toBe(401);
    await expect(response.json()).resolves.toMatchObject({ error: "access_not_configured" });
    await expect(learned()).resolves.toBeUndefined();
  });

  it("learns nothing once the installation has members", async () => {
    await db.exec(
      "INSERT INTO users (id, email, name) VALUES ('usr_old', 'old@acme.test', 'Old'); " +
        "INSERT INTO workspace_members (workspace_id, user_id, role) VALUES ('ws_demo', 'usr_old', 'owner');",
    );
    const response = await me(await team.token("owner@acme.test"));
    expect(response.status).toBe(401);
    await expect(response.json()).resolves.toMatchObject({ error: "access_not_configured" });
    await expect(learned()).resolves.toBeUndefined();
  });

  it("leaves the variables in charge when they are set", async () => {
    env = { ...env, ACCESS_TEAM_DOMAIN: "acme.cloudflareaccess.com", ACCESS_AUD: "aud_acme" } as Env;
    expect((await me(await team.token("owner@acme.test"))).status).toBe(200);
    expect((await me(await other.token("intruder@evil.test"))).status).toBe(401);
    await expect(learned()).resolves.toBeUndefined();
    expect(await health()).toBe("jwt");
  });

  it.each([
    ["the team domain", { ACCESS_TEAM_DOMAIN: "acme.cloudflareaccess.com" }],
    ["the audience", { ACCESS_AUD: "aud_acme" }],
  ])("lets nobody in, and learns nothing, with only %s set", async (_name, variables) => {
    env = { ...env, ...variables, ACCESS_TRUST_HEADERS: "true" } as Env;
    expect((await me(await team.token("owner@acme.test"))).status).toBe(401);
    expect((await me(await other.token("intruder@evil.test"))).status).toBe(401);
    const byHeader = new Request("http://pf.test/api/me", {
      headers: { "CF-Access-Authenticated-User-Email": "intruder@evil.test" },
    });
    expect((await worker.fetch(byHeader, env)).status).toBe(401);
    expect(await learned()).toBeUndefined();
    expect(await health()).toBe("unconfigured");
  });

  it("learns nothing once the first owner is named, even from a token with that email", async () => {
    env = { ...env, INITIAL_OWNER_EMAIL: "owner@acme.test" } as Env;
    expect((await me(await other.token("owner@acme.test"))).status).toBe(401);
    expect(await learned()).toBeUndefined();
    expect(await db.all("SELECT role FROM workspace_members")).toEqual([]);
  });

  it("makes only the named person the first owner", async () => {
    env = {
      ...env,
      INITIAL_OWNER_EMAIL: "Owner@acme.test",
      ACCESS_TEAM_DOMAIN: "acme.cloudflareaccess.com",
      ACCESS_AUD: "aud_acme",
    } as Env;
    await me(await team.token("early@acme.test"));
    expect(await db.all("SELECT role FROM workspace_members")).toEqual([]);
    await me(await team.token("owner@acme.test"));
    expect(await db.all("SELECT u.email, m.role FROM workspace_members m JOIN users u ON u.id = m.user_id")).toEqual([
      { email: "owner@acme.test", role: "owner" },
    ]);
  });

  it("makes one owner of several first sign-ins at once", async () => {
    env = { ...env, ACCESS_TEAM_DOMAIN: "acme.cloudflareaccess.com", ACCESS_AUD: "aud_acme" } as Env;
    const tokens = await Promise.all([1, 2, 3, 4].map((n) => team.token(`p${n}@acme.test`)));
    await Promise.all(tokens.map((token) => me(token)));
    expect(await db.all("SELECT role FROM workspace_members")).toEqual([{ role: "owner" }]);
  });

  it("ignores development mode on a deployed Worker", async () => {
    env = { ...env, AUTH_MODE: "development", BUILD_ID: "abc1234" } as Env;
    expect((await me()).status).toBe(401);
    expect(await db.all("SELECT role FROM workspace_members")).toEqual([]);
  });

  it("answers 503 instead of demo data when a deployed Worker has lost its database", async () => {
    env = { ACCESS_TRUST_HEADERS: "true", DATABASE_DRIVER: "postgres" } as Env;
    const request = new Request("http://pf.test/api/projects", {
      headers: { "CF-Access-Authenticated-User-Email": "a@acme.test" },
    });
    const response = await worker.fetch(request, env);
    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({ error: "database_required" });
  });
});
