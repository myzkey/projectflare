import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import worker from "../packages/cloudflare/src";
import type { Env } from "../packages/cloudflare/src/infrastructure/cloudflare/env";
import {
  clearOidcKeyCache,
  verifyOidcJwt,
} from "../packages/cloudflare/src/infrastructure/cloudflare/identity/oidc-jwt";
import { forgetInstanceSettings } from "../packages/cloudflare/src/infrastructure/database/repositories/instance-settings-repository";
import { signInManaged } from "../packages/cloudflare/src/infrastructure/cloudflare/identity/managed-user";
import { createTestDatabase, isWrite, type TestDatabase, testDialects } from "./support/databases";

const encode = (value: unknown) => Buffer.from(JSON.stringify(value)).toString("base64url");
const issuer = "https://idp.example.com/";
const jwksUrl = "https://idp.example.com/.well-known/jwks.json";
const config = { instanceId: "inst_a", issuer, audience: "projectflare", jwksUrl };
const secret = "provisioning-secret-of-the-control-plane";

/** An identity provider with an RSA key (and optionally an EC key), serving them as a JWKS. */
async function identityProvider() {
  const rsa = (await crypto.subtle.generateKey(
    { name: "RSASSA-PKCS1-v1_5", modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: "SHA-256" },
    true,
    ["sign", "verify"],
  )) as CryptoKeyPair;
  const ec = (await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, [
    "sign",
    "verify",
  ])) as CryptoKeyPair;
  const keys = [
    { ...(await crypto.subtle.exportKey("jwk", rsa.publicKey)), kid: "rsa_1", use: "sig" },
    { ...(await crypto.subtle.exportKey("jwk", ec.publicKey)), kid: "ec_1", use: "sig" },
  ];
  const published = { keys: [keys[0]] as unknown[] };
  let fetches = 0;
  let down = false;
  const fetcher = (async (url: string) => {
    fetches += 1;
    if (down || url !== jwksUrl) return new Response("unavailable", { status: 503 });
    return Response.json(published);
  }) as typeof fetch;
  const now = Math.floor(Date.now() / 1000);
  const claims = (subject: string, email: string) => ({
    iss: issuer,
    aud: "projectflare",
    sub: subject,
    email,
    email_verified: true,
    pf_instance: "inst_a",
    iat: now,
    exp: now + 600,
  });
  const token = async (
    payload: Record<string, unknown>,
    header: Record<string, unknown> = { alg: "RS256", kid: "rsa_1" },
  ) => {
    const unsigned = `${encode(header)}.${encode(payload)}`;
    const data = new TextEncoder().encode(unsigned);
    const signature =
      header.alg === "ES256"
        ? await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, ec.privateKey, data)
        : await crypto.subtle.sign("RSASSA-PKCS1-v1_5", rsa.privateKey, data);
    return `${unsigned}.${Buffer.from(signature).toString("base64url")}`;
  };
  return {
    claims,
    token,
    fetcher,
    fetches: () => fetches,
    publishEc: () => published.keys.push(keys[1]),
    setDown: (value: boolean) => {
      down = value;
    },
  };
}

describe("verifying managed mode's OIDC ID token", () => {
  beforeEach(() => clearOidcKeyCache());

  it("accepts a token of this issuer, audience and instance with a verified email", async () => {
    const idp = await identityProvider();
    const token = await idp.token({ ...idp.claims("sub-1", "Owner@Example.com"), name: "Owner" });
    await expect(verifyOidcJwt(token, config, { fetcher: idp.fetcher })).resolves.toEqual({
      issuer,
      subject: "sub-1",
      email: "owner@example.com",
      name: "Owner",
    });
  });

  it.each([
    ["another issuer", { iss: "https://other.example.com/" }],
    ["another audience", { aud: ["someone-else"] }],
    ["another instance", { pf_instance: "inst_b" }],
    ["no instance", { pf_instance: undefined }],
    ["an expired token", { exp: Math.floor(Date.now() / 1000) - 1 }],
    ["no expiry", { exp: undefined }],
    ["a token not valid yet", { nbf: Math.floor(Date.now() / 1000) + 3600 }],
    ["a lifetime over a day", { exp: Math.floor(Date.now() / 1000) + 2 * 86400 }],
    ["no subject", { sub: "" }],
    ["an unverified email", { email_verified: false }],
    ["no email", { email: undefined }],
  ])("refuses %s", async (_name, override) => {
    const idp = await identityProvider();
    const token = await idp.token({ ...idp.claims("sub-1", "a@example.com"), ...override });
    await expect(verifyOidcJwt(token, config, { fetcher: idp.fetcher })).resolves.toBeNull();
  });

  it("refuses unsigned, HMAC and tampered tokens, and a key used with another algorithm", async () => {
    const idp = await identityProvider();
    const claims = idp.claims("sub-1", "a@example.com");
    const none = `${encode({ alg: "none", kid: "rsa_1" })}.${encode(claims)}.`;
    const hs = `${encode({ alg: "HS256", kid: "rsa_1" })}.${encode(claims)}.c2lnbmF0dXJl`;
    const valid = await idp.token(claims);
    const tampered = `${valid.split(".")[0]}.${encode({ ...claims, sub: "admin" })}.${valid.split(".")[2]}`;
    const confused = await idp.token(claims, { alg: "ES256", kid: "rsa_1" });
    for (const token of [none, hs, tampered, confused, "not-a-jwt", null]) {
      await expect(verifyOidcJwt(token, config, { fetcher: idp.fetcher })).resolves.toBeNull();
    }
  });

  it("follows a key rotation, and keeps known keys while the JWKS cannot be fetched", async () => {
    const idp = await identityProvider();
    const rsaToken = await idp.token(idp.claims("sub-1", "a@example.com"));
    const ecToken = await idp.token(idp.claims("sub-1", "a@example.com"), { alg: "ES256", kid: "ec_1" });
    expect(await verifyOidcJwt(rsaToken, config, { fetcher: idp.fetcher })).not.toBeNull();
    // Not published yet, and asked again within 30 seconds: refused without another fetch.
    expect(await verifyOidcJwt(ecToken, config, { fetcher: idp.fetcher })).toBeNull();
    expect(idp.fetches()).toBe(1);

    idp.publishEc();
    vi.useFakeTimers({ now: Date.now() + 60_000, toFake: ["Date"] });
    try {
      expect(await verifyOidcJwt(ecToken, config, { fetcher: idp.fetcher })).toMatchObject({ subject: "sub-1" });
      expect(idp.fetches()).toBe(2);
      idp.setDown(true);
      vi.setSystemTime(Date.now() + 11 * 60_000);
      expect(
        await verifyOidcJwt(rsaToken, config, { fetcher: idp.fetcher, now: Date.now() - 11 * 60_000 }),
      ).not.toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });
});

describe.each(testDialects)("managed mode on %s", (dialect) => {
  let db: TestDatabase;
  let env: Env;
  let idp: Awaited<ReturnType<typeof identityProvider>>;

  const call = (path: string, init: RequestInit = {}) => worker.fetch(new Request(`http://pf.test${path}`, init), env);
  const asUser = async (path: string, token: string, init: RequestInit = {}) =>
    call(path, { ...init, headers: { authorization: `Bearer ${token}`, ...(init.headers as Record<string, string>) } });
  const provision = (owner: Record<string, unknown>, options: { secret?: string; instanceId?: string } = {}) =>
    call("/api/system/provision", {
      method: "POST",
      headers: { authorization: `Bearer ${options.secret ?? secret}`, "content-type": "application/json" },
      body: JSON.stringify({ instanceId: options.instanceId ?? "inst_a", owner }),
    });
  const owner = { issuer, subject: "owner-sub", email: "owner@example.com", name: "Owner" };
  const tokenOf = (subject: string, email: string, extra: Record<string, unknown> = {}) =>
    idp.token({ ...idp.claims(subject, email), ...extra });

  beforeEach(async () => {
    clearOidcKeyCache();
    idp = await identityProvider();
    vi.stubGlobal("fetch", idp.fetcher);
    db = await createTestDatabase(dialect);
    env = {
      ...db.env,
      AUTH_MODE: "managed",
      MANAGED_INSTANCE_ID: "inst_a",
      OIDC_ISSUER: issuer,
      OIDC_AUDIENCE: "projectflare",
      OIDC_JWKS_URL: jwksUrl,
      PROVISIONING_SECRET: secret,
    } as Env;
  });
  afterEach(() => vi.unstubAllGlobals());

  it("refuses everything while its settings are incomplete, and never falls back to Access or the local user", async () => {
    env = { ...env, OIDC_JWKS_URL: "http://idp.example.com/jwks" } as Env;
    const token = await tokenOf("owner-sub", "owner@example.com");
    for (const response of [
      await asUser("/api/me", token),
      await call("/api/me", { headers: { "CF-Access-Authenticated-User-Email": "owner@example.com" } }),
      await call("/mcp", { method: "POST", headers: { "content-type": "application/json" }, body: "{}" }),
      await provision(owner),
    ]) {
      expect(response.status).toBe(503);
      await expect(response.json()).resolves.toMatchObject({ error: "auth_not_configured" });
    }
    const health = (await (await call("/api/health")).json()) as Record<string, unknown>;
    expect(health).toMatchObject({ authMode: "managed", access: null, managed: { configured: false } });
    expect(await db.get("SELECT COUNT(*) AS count FROM workspace_members")).toEqual({ count: 0 });
  });

  it("refuses valid tokens until the owner is provisioned, and the first visitor never becomes owner", async () => {
    const token = await tokenOf("owner-sub", "owner@example.com");
    const before = await asUser("/api/me", token);
    expect(before.status).toBe(503);
    await expect(before.json()).resolves.toMatchObject({ error: "instance_not_provisioned" });
    expect((await call("/mcp", { method: "POST" })).status).toBe(503);
    expect((await call("/api/cli/me", { headers: { authorization: `Bearer ${token}` } })).status).toBe(503);
    expect(await db.get("SELECT COUNT(*) AS count FROM user_identities")).toEqual({ count: 0 });
    expect(await db.get("SELECT COUNT(*) AS count FROM workspace_members")).toEqual({ count: 0 });
    const health = (await (await call("/api/health")).json()) as Record<string, unknown>;
    expect(health).toMatchObject({ managed: { configured: true, provisioned: false } });
  });

  it("provisions the owner once, only with the control plane's secret, this instance and issuer", async () => {
    expect((await provision(owner, { secret: "wrong" })).status).toBe(401);
    expect((await provision(owner, { secret: "" })).status).toBe(401);
    expect((await provision(owner, { instanceId: "inst_b" })).status).toBe(409);
    expect((await provision({ ...owner, issuer: "https://other.example.com/" })).status).toBe(400);

    const first = await provision(owner);
    expect(first.status).toBe(200);
    const { ownerUserId } = (await first.json()) as { ownerUserId: string };
    // A retry answers the same; another owner is refused.
    await expect((await provision(owner)).json()).resolves.toMatchObject({ ownerUserId });
    const other = await provision({ ...owner, subject: "intruder", email: "intruder@example.com" });
    expect(other.status).toBe(409);
    await expect(other.json()).resolves.toMatchObject({ error: "already_provisioned" });

    const me = await asUser("/api/me", await tokenOf("owner-sub", "owner@example.com"));
    expect(me.status).toBe(200);
    await expect(me.json()).resolves.toMatchObject({ id: ownerUserId, email: "owner@example.com" });
    expect(await db.all("SELECT user_id, role FROM workspace_members")).toEqual([
      { user_id: ownerUserId, role: "owner" },
    ]);
    const audits = await db.all<{ action: string }>(
      "SELECT action FROM audit_logs WHERE action = 'instance.provisioned'",
    );
    expect(audits).toHaveLength(1);
    // The secret signs nobody in.
    expect((await asUser("/api/me", secret)).status).toBe(401);
  });

  it("refuses an owner it cannot name, and names one without a name after the email's local part", async () => {
    for (const [override, error] of [
      [{ subject: "" }, "subject_required"],
      [{ subject: "x".repeat(256) }, "subject_required"],
      [{ email: "not-an-email" }, "email_required"],
      [{ email: undefined }, "email_required"],
      [{ name: "Bad\u0000Name" }, "invalid_name"],
      [{ name: "x".repeat(81) }, "invalid_name"],
    ] as const) {
      const response = await provision({ ...owner, ...override });
      expect(response.status, error).toBe(400);
      await expect(response.json()).resolves.toMatchObject({ error });
    }
    const malformed = await call("/api/system/provision", {
      method: "POST",
      headers: { authorization: `Bearer ${secret}`, "content-type": "application/json" },
      body: "not json",
    });
    expect(malformed.status).toBe(409);
    await expect(malformed.json()).resolves.toMatchObject({ error: "instance_mismatch" });
    expect(await db.get("SELECT COUNT(*) AS count FROM system_provisioning")).toEqual({ count: 0 });

    const first = await provision({ ...owner, email: " Owner@Example.com ", name: "  " });
    expect(first.status).toBe(200);
    const { ownerUserId } = (await first.json()) as { ownerUserId: string };
    expect(ownerUserId).toMatch(/^usr_[0-9a-f]{32}$/);
    expect(await db.get("SELECT email, name FROM users WHERE id = ?", ownerUserId)).toEqual({
      email: "owner@example.com",
      name: "owner",
    });
    expect(await db.get("SELECT issuer, subject, user_id FROM user_identities")).toEqual({
      issuer,
      subject: "owner-sub",
      user_id: ownerUserId,
    });
    expect(
      await db.get(
        "SELECT workspace_id, actor_user_id, actor_type, source, target_type, target_id, outcome, metadata_json FROM audit_logs WHERE action = 'instance.provisioned'",
      ),
    ).toEqual({
      workspace_id: "ws_demo",
      actor_user_id: null,
      actor_type: "system",
      source: "api",
      target_type: "user",
      target_id: ownerUserId,
      outcome: "success",
      metadata_json: JSON.stringify({ instanceId: "inst_a" }),
    });
    // Another owner of the same issuer and subject is the same owner: answered again, nothing written twice.
    const again = await provision({ ...owner, email: "renamed@example.com", name: "Renamed" });
    await expect(again.json()).resolves.toEqual({ provisioned: true, instanceId: "inst_a", ownerUserId });
    expect(await db.get("SELECT email, name FROM users WHERE id = ?", ownerUserId)).toEqual({
      email: "owner@example.com",
      name: "owner",
    });
    expect(await db.get("SELECT COUNT(*) AS count FROM audit_logs WHERE action = 'instance.provisioned'")).toEqual({
      count: 1,
    });
  });

  it("refuses an owner whose email another user has, and makes a bound member the owner", async () => {
    await db.exec("INSERT INTO users (id, email, name) VALUES ('usr_access', 'owner@example.com', 'Access')");
    const taken = await provision(owner);
    expect(taken.status).toBe(409);
    await expect(taken.json()).resolves.toMatchObject({ error: "identity_email_in_use" });
    expect(await db.get("SELECT COUNT(*) AS count FROM system_provisioning")).toEqual({ count: 0 });

    // The person is bound to the identity already, and an admin: they become the owner, keeping their id and name.
    await db.exec(
      `INSERT INTO user_identities (issuer, subject, user_id) VALUES ('${issuer}', 'owner-sub', 'usr_access')`,
    );
    await db.exec(
      "INSERT INTO workspace_members (workspace_id, user_id, role) VALUES ('ws_demo', 'usr_access', 'admin')",
    );
    const promoted = await provision(owner);
    expect(promoted.status).toBe(200);
    await expect(promoted.json()).resolves.toEqual({
      provisioned: true,
      instanceId: "inst_a",
      ownerUserId: "usr_access",
    });
    expect(await db.all("SELECT user_id, role FROM workspace_members")).toEqual([
      { user_id: "usr_access", role: "owner" },
    ]);
    expect(await db.get("SELECT name FROM users WHERE id = 'usr_access'")).toEqual({ name: "Access" });
    expect(await db.get("SELECT owner_user_id FROM system_provisioning")).toEqual({ owner_user_id: "usr_access" });
    // A member made owner is not a new owner: no provisioning entry.
    expect(await db.get("SELECT COUNT(*) AS count FROM audit_logs")).toEqual({ count: 0 });
  });

  it("links an identity only to an existing user, recording the first link once", async () => {
    await provision(owner);
    const link = (body: Record<string, unknown>) =>
      call("/api/system/identities", {
        method: "POST",
        headers: { authorization: `Bearer ${secret}`, "content-type": "application/json" },
        body: JSON.stringify(body),
      });
    const nobody = await link({ issuer, subject: "member-sub", email: "nobody@example.com" });
    expect(nobody.status).toBe(404);
    await expect(nobody.json()).resolves.toMatchObject({ error: "user_not_found" });
    const otherIssuer = await link({ issuer: "https://other.example.com/", subject: "s", email: "owner@example.com" });
    expect(otherIssuer.status).toBe(400);
    await expect(otherIssuer.json()).resolves.toMatchObject({ error: "issuer_mismatch" });

    await db.exec("INSERT INTO users (id, email, name) VALUES ('usr_access', 'member@example.com', 'Member')");
    const linked = await link({ issuer, subject: "member-sub", email: "Member@Example.com" });
    await expect(linked.json()).resolves.toEqual({ linked: true, userId: "usr_access" });
    await expect((await link({ issuer, subject: "member-sub", email: "member@example.com" })).json()).resolves.toEqual({
      linked: true,
      userId: "usr_access",
    });
    const taken = await link({ issuer, subject: "owner-sub", email: "member@example.com" });
    await expect(taken.json()).resolves.toMatchObject({ error: "identity_in_use" });
    const second = await link({ issuer, subject: "member-sub-2", email: "member@example.com" });
    await expect(second.json()).resolves.toMatchObject({ error: "user_has_identity" });
    expect(
      await db.all(
        "SELECT actor_type, target_id, metadata_json FROM audit_logs WHERE action = 'identity.linked' ORDER BY id",
      ),
    ).toEqual([{ actor_type: "system", target_id: "usr_access", metadata_json: JSON.stringify({ issuer }) }]);
  });

  it("settles concurrent provisioning of different owners on one", async () => {
    const results = await Promise.all(
      ["a", "b", "c"].map((name) => provision({ issuer, subject: `sub-${name}`, email: `${name}@example.com` })),
    );
    expect(results.map((response) => response.status).sort()).toEqual([200, 409, 409]);
    const members = await db.all<{ role: string }>("SELECT role FROM workspace_members");
    expect(members).toEqual([{ role: "owner" }]);
    const row = await db.get<{ owner_subject: string }>("SELECT owner_subject FROM system_provisioning");
    const winner = results.findIndex((response) => response.status === 200);
    expect(row?.owner_subject).toBe(`sub-${["a", "b", "c"][winner]}`);
  });

  it("refuses tokens of another instance, audience or issuer, expired ones and none", async () => {
    await provision(owner);
    for (const extra of [
      { pf_instance: "inst_b" },
      { aud: "another-client" },
      { iss: "https://other.example.com/" },
      { exp: Math.floor(Date.now() / 1000) - 5 },
    ]) {
      const response = await asUser("/api/me", await tokenOf("owner-sub", "owner@example.com", extra));
      expect(response.status).toBe(401);
    }
    expect((await call("/api/me")).status).toBe(401);
    expect((await asUser("/api/me", "garbage")).status).toBe(401);
  });

  it("keys people by issuer and subject: email changes follow, and an email in use is never merged", async () => {
    await provision(owner);
    // Someone who signed in through Access before the move to managed mode.
    await db.exec("INSERT INTO users (id, email, name) VALUES ('usr_access', 'member@example.com', 'Member')");
    await db.exec(
      "INSERT INTO workspace_members (workspace_id, user_id, role) VALUES ('ws_demo', 'usr_access', 'admin')",
    );

    const taken = await asUser("/api/me", await tokenOf("stranger-sub", "member@example.com"));
    expect(taken.status).toBe(403);
    await expect(taken.json()).resolves.toMatchObject({ error: "identity_email_in_use" });

    const link = (subject: string, email: string, key = secret) =>
      call("/api/system/identities", {
        method: "POST",
        headers: { authorization: `Bearer ${key}`, "content-type": "application/json" },
        body: JSON.stringify({ issuer, subject, email }),
      });
    expect((await link("member-sub", "member@example.com", "wrong")).status).toBe(401);
    expect((await link("member-sub", "member@example.com")).status).toBe(200);
    expect((await link("member-sub", "member@example.com")).status).toBe(200);
    // An identity is never moved to another user, and a user keeps one per issuer.
    expect((await link("owner-sub", "member@example.com")).status).toBe(409);
    expect((await link("member-sub-2", "member@example.com")).status).toBe(409);

    const member = await asUser("/api/me", await tokenOf("member-sub", "member@example.com"));
    await expect(member.json()).resolves.toMatchObject({ id: "usr_access" });

    // The owner's email changes at the provider: same user; changing to a taken email keeps the old one.
    const ownerId = (
      (await (await asUser("/api/me", await tokenOf("owner-sub", "owner@example.com"))).json()) as {
        id: string;
      }
    ).id;
    const renamed = await asUser("/api/me", await tokenOf("owner-sub", "new-owner@example.com"));
    await expect(renamed.json()).resolves.toMatchObject({ id: ownerId, email: "new-owner@example.com" });
    const collided = await asUser("/api/me", await tokenOf("owner-sub", "member@example.com"));
    await expect(collided.json()).resolves.toMatchObject({ id: ownerId, email: "new-owner@example.com" });
  });

  it("writes nothing on sign-in while read-only: existing people read, new ones and invitations wait", async () => {
    await provision(owner);
    const ownerToken = await tokenOf("owner-sub", "owner@example.com");
    expect((await asUser("/api/me", ownerToken)).status).toBe(200);
    const invited = await asUser("/api/workspaces/ws_demo/invitations", ownerToken, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email: "invitee@example.com", role: "member" }),
    });
    expect(invited.status).toBe(201);
    await db.exec("INSERT INTO instance_settings (id, limits_json, state) VALUES ('instance', '{}', 'read_only')");
    forgetInstanceSettings(env);
    const rows = async () => ({
      users: await db.all("SELECT id, email, updated_at FROM users ORDER BY id"),
      identities: await db.all("SELECT subject FROM user_identities ORDER BY subject"),
      members: await db.all("SELECT user_id FROM workspace_members ORDER BY user_id"),
      invitations: await db.all("SELECT accepted_at FROM workspace_invitations"),
      audits: await db.all("SELECT id FROM audit_logs ORDER BY id"),
    });
    const before = await rows();

    // An email change at the provider waits too.
    const renamed = await asUser("/api/me", await tokenOf("owner-sub", "renamed@example.com"));
    expect(renamed.status).toBe(200);
    await expect(renamed.json()).resolves.toMatchObject({ email: "owner@example.com" });
    const invitee = await asUser("/api/me", await tokenOf("invitee-sub", "invitee@example.com"));
    expect(invitee.status).toBe(503);
    await expect(invitee.json()).resolves.toMatchObject({ error: "instance_read_only" });
    expect(await rows()).toEqual(before);

    await db.exec("UPDATE instance_settings SET state = 'active'");
    forgetInstanceSettings(env);
    expect((await asUser("/api/me", await tokenOf("invitee-sub", "invitee@example.com"))).status).toBe(200);
    expect(await db.all("SELECT accepted_at FROM workspace_invitations WHERE accepted_at IS NULL")).toEqual([]);
  });

  it("cuts a provider's long name to 80 characters, and uses the email's local part for an invalid one", async () => {
    await provision(owner);
    const long = `${"名".repeat(79)}😀 and more`;
    const cut = await asUser("/api/me", await tokenOf("long-sub", "long@example.com", { name: long }));
    expect(cut.status).toBe(200);
    // 79 characters and the emoji would be 81 UTF-16 units: cut before it, never halving it.
    await expect(cut.json()).resolves.toMatchObject({ name: "名".repeat(79) });
    expect(await db.get("SELECT name FROM users WHERE email = 'long@example.com'")).toEqual({ name: "名".repeat(79) });

    const spaced = await asUser(
      "/api/me",
      await tokenOf("spaced-sub", "spaced@example.com", { name: ` Ada \n ${"x".repeat(100)}` }),
    );
    expect(spaced.status).toBe(200);
    expect(await db.get("SELECT name FROM users WHERE email = 'spaced@example.com'")).toEqual({
      name: `Ada ${"x".repeat(76)}`,
    });

    for (const [subject, email, name] of [
      ["ctrl-sub", "ctrl@example.com", "Bad\u0000Name"],
      ["blank-sub", "blank@example.com", "   "],
    ]) {
      const response = await asUser("/api/me", await tokenOf(subject, email, { name }));
      expect(response.status).toBe(200);
      expect(await db.get("SELECT name FROM users WHERE email = ?", email)).toEqual({ name: email.split("@")[0] });
    }
  });

  it("lets new people in without any role, joins them by invitation, and keeps the existing authorization", async () => {
    await provision(owner);
    const ownerToken = await tokenOf("owner-sub", "owner@example.com");
    const strangerToken = await tokenOf("stranger-sub", "stranger@example.com");
    const stranger = await asUser("/api/me", strangerToken);
    expect(stranger.status).toBe(200);
    // Not a member: the organization is not shown to them (the existing rule, 404).
    expect((await asUser("/api/workspaces/ws_demo/members", strangerToken)).status).toBe(404);

    const invited = await asUser("/api/workspaces/ws_demo/invitations", ownerToken, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email: "invitee@example.com", role: "member" }),
    });
    expect(invited.status).toBe(201);
    const invitee = await tokenOf("invitee-sub", "invitee@example.com");
    expect((await asUser("/api/me", invitee)).status).toBe(200);
    expect((await asUser("/api/workspaces/ws_demo/members", invitee)).status).toBe(200);
    // MCP still takes ProjectFlare API tokens only.
    const mcp = await call("/mcp", {
      method: "POST",
      headers: { authorization: `Bearer ${ownerToken}`, "content-type": "application/json" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" }),
    });
    expect(mcp.status).toBe(401);
    // So does /api/cli/: the sign-in token is not an API token there.
    const cli = await call("/api/cli/me", { headers: { authorization: `Bearer ${ownerToken}` } });
    expect(cli.status).toBe(401);
  });

  it("signs a member in with two reads and no write, and still admits an invitee on their next request", async () => {
    await provision(owner);
    const ownerToken = await tokenOf("owner-sub", "owner@example.com");
    const signInCost = async (token: string) => {
      await signInManaged(new Request("http://pf.test/api/me", { headers: { authorization: `Bearer ${token}` } }), env);
      db.statements.length = 0;
      await signInManaged(new Request("http://pf.test/api/me", { headers: { authorization: `Bearer ${token}` } }), env);
      return { queries: db.statements.length, writes: db.statements.filter(isWrite).length };
    };
    // The provisioning record and the user with their membership. Before: also their open invitations (3 reads).
    expect(await signInCost(ownerToken)).toEqual({ queries: 2, writes: 0 });

    // Someone who belongs nowhere is checked on every request, so an invitation made meanwhile is taken up.
    const inviteeToken = await tokenOf("invitee-sub", "invitee@example.com");
    expect((await asUser("/api/me", inviteeToken)).status).toBe(200);
    expect((await asUser("/api/workspaces/ws_demo/members", inviteeToken)).status).toBe(404);
    const invited = await asUser("/api/workspaces/ws_demo/invitations", ownerToken, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email: "invitee@example.com", role: "member" }),
    });
    expect(invited.status).toBe(201);
    expect((await asUser("/api/workspaces/ws_demo/members", inviteeToken)).status).toBe(200);
    expect(await signInCost(inviteeToken)).toEqual({ queries: 2, writes: 0 });

    // Removed: refused at once, and not added back by signing in.
    const invitee = await db.get<{ id: string }>("SELECT id FROM users WHERE email = 'invitee@example.com'");
    const removed = await asUser(`/api/workspaces/ws_demo/members/${invitee?.id}`, ownerToken, { method: "DELETE" });
    expect(removed.status).toBeLessThan(300);
    expect((await asUser("/api/workspaces/ws_demo/members", inviteeToken)).status).toBe(404);
    expect(await db.get("SELECT role FROM workspace_members WHERE user_id = ?", invitee?.id)).toBeUndefined();
  });
});
