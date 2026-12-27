import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import worker from "../packages/cloudflare/src";
import type { Env } from "../packages/cloudflare/src/infrastructure/cloudflare/env";
import {
  clearAccessKeyCache,
  verifyAccessJwt,
} from "../packages/cloudflare/src/infrastructure/cloudflare/identity/access-jwt";
import {
  clearOidcKeyCache,
  verifyOidcJwt,
} from "../packages/cloudflare/src/infrastructure/cloudflare/identity/oidc-jwt";
import { createD1UserRepository } from "../packages/cloudflare/src/infrastructure/database/repositories/user-repository";
import { createTestDatabase, type TestDatabase, testDialects } from "./support/databases";

const encode = (value: unknown) => Buffer.from(JSON.stringify(value)).toString("base64url");
const raw = (value: string) => Buffer.from(value).toString("base64url");
const teamDomain = "team.cloudflareaccess.com";
const accessConfig = { teamDomain, audience: "aud_123" };
const oidcConfig = {
  instanceId: "inst_a",
  issuer: "https://idp.example.com/",
  audience: "projectflare",
  jwksUrl: "https://idp.example.com/jwks",
};

async function signer(kid: string) {
  const pair = (await crypto.subtle.generateKey(
    { name: "RSASSA-PKCS1-v1_5", modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: "SHA-256" },
    true,
    ["sign", "verify"],
  )) as CryptoKeyPair;
  const jwk = { ...(await crypto.subtle.exportKey("jwk", pair.publicKey)), kid };
  const header = encode({ alg: "RS256", kid });
  /** A token over this payload part, signed with the key. */
  const sign = async (payloadPart: string) => {
    const unsigned = `${header}.${payloadPart}`;
    const signature = await crypto.subtle.sign(
      "RSASSA-PKCS1-v1_5",
      pair.privateKey,
      new TextEncoder().encode(unsigned),
    );
    return `${unsigned}.${Buffer.from(signature).toString("base64url")}`;
  };
  const fetcher = (async () => Response.json({ keys: [jwk] })) as unknown as typeof fetch;
  return { header, jwk, sign, fetcher };
}

const accessClaims = () => ({
  aud: ["aud_123"],
  iss: `https://${teamDomain}`,
  exp: Math.floor(Date.now() / 1000) + 600,
  email: "dev@example.com",
});
const oidcClaims = () => ({
  iss: oidcConfig.issuer,
  aud: "projectflare",
  sub: "sub-1",
  email: "dev@example.com",
  email_verified: true,
  pf_instance: "inst_a",
  iat: Math.floor(Date.now() / 1000),
  exp: Math.floor(Date.now() / 1000) + 600,
});

describe("sign-in tokens", () => {
  beforeEach(() => {
    clearAccessKeyCache();
    clearOidcKeyCache();
  });
  afterEach(() => vi.restoreAllMocks());

  const verifiers = [
    [
      "Access",
      (token: string, fetcher: typeof fetch) => verifyAccessJwt(token, accessConfig, { fetcher }),
      accessClaims,
    ],
    ["OIDC", (token: string, fetcher: typeof fetch) => verifyOidcJwt(token, oidcConfig, { fetcher }), oidcClaims],
  ] as const;

  describe.each(verifiers)("of %s", (_name, verify, claims) => {
    it("reads no claim of a token whose signature does not verify", async () => {
      const key = await signer("key_1");
      // Fetch the keys first, so that only the token is parsed below.
      expect(await verify(await key.sign(encode(claims())), key.fetcher)).not.toBeNull();
      const parse = vi.spyOn(JSON, "parse");
      const forged = `${key.header}.${encode({ ...claims(), email: "admin@example.com" })}.${raw("not a signature")}`;
      await expect(verify(forged, key.fetcher)).resolves.toBeNull();
      // The header, for the key; never the payload.
      expect(parse).toHaveBeenCalledTimes(1);
    });

    it("refuses a signed token whose payload is not JSON", async () => {
      const key = await signer("key_1");
      await expect(verify(await key.sign(raw("not json")), key.fetcher)).resolves.toBeNull();
      await expect(verify(await key.sign("@@@"), key.fetcher)).resolves.toBeNull();
    });

    it.each(["X", "a+b/", "abc=====", "!!!!", ""])(
      "refuses a token whose signature part is not base64url (%j) instead of throwing",
      async (signature) => {
        const key = await signer("key_1");
        const [header, payload] = (await key.sign(encode(claims()))).split(".");
        await expect(verify(`${header}.${payload}.${signature}`, key.fetcher)).resolves.toBeNull();
      },
    );
  });
});

describe.each(testDialects)("signing in through Access on %s", (dialect) => {
  let db: TestDatabase;
  let env: Env;

  const me = async (headers: Record<string, string>) =>
    worker.fetch(new Request("http://pf.test/api/me", { headers }), env);
  const signedIn = async (email: string) => {
    const response = await me({ "CF-Access-Authenticated-User-Email": email });
    expect(response.status).toBe(200);
    return ((await response.json()) as { id: string }).id;
  };
  /** The 32-bit hash earlier versions derived user ids from. */
  const oldId = (email: string) => {
    let hash = 0;
    for (let index = 0; index < email.length; index += 1) hash = Math.imul(31, hash) + email.charCodeAt(index);
    return `usr_${Math.abs(hash).toString(36)}`;
  };

  beforeEach(async () => {
    db = await createTestDatabase(dialect);
    env = db.env;
  });
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it("answers 401, not 500, to an Access token whose signature is not base64", async () => {
    clearAccessKeyCache();
    const key = await signer("key_1");
    vi.stubGlobal("fetch", key.fetcher);
    env = { ...db.env, ACCESS_TRUST_HEADERS: undefined, ACCESS_TEAM_DOMAIN: teamDomain, ACCESS_AUD: "aud_123" } as Env;
    const [header, payload] = (await key.sign(encode(accessClaims()))).split(".");
    const response = await me({ "Cf-Access-Jwt-Assertion": `${header}.${payload}.X` });
    expect(response.status).toBe(401);
    expect(await me({ "Cf-Access-Jwt-Assertion": await key.sign(encode(accessClaims())) })).toHaveProperty(
      "status",
      200,
    );
  });

  it("gives a new user a random id, and the same id on the next sign-in", async () => {
    const id = await signedIn("new@example.com");
    expect(id).toMatch(/^usr_[0-9a-f]{32}$/);
    expect(id).not.toBe(oldId("new@example.com"));
    expect(await signedIn("new@example.com")).toBe(id);
  });

  it("cuts the name Access sends to 80 characters instead of refusing the sign-in", async () => {
    const response = await me({
      "CF-Access-Authenticated-User-Email": "long@example.com",
      "CF-Access-Authenticated-User-Name": `Ada   ${"L".repeat(200)}`,
    });
    expect(response.status).toBe(200);
    const name = `Ada ${"L".repeat(76)}`;
    await expect(response.json()).resolves.toMatchObject({ name });
    await expect(db.get("SELECT name FROM users WHERE email = ?", "long@example.com")).resolves.toEqual({ name });
  });

  it("keeps the id of a user created by an earlier version", async () => {
    await db.exec(
      `INSERT INTO users (id, email, name) VALUES ('${oldId("old@example.com")}', 'old@example.com', 'Old')`,
    );
    expect(await signedIn("old@example.com")).toBe(oldId("old@example.com"));
    await expect(db.get("SELECT COUNT(*) AS count FROM users WHERE email = ?", "old@example.com")).resolves.toEqual({
      count: 1,
    });
  });

  it("lets in a person whose email had the same old id as an existing user's", async () => {
    // "ob" and "pC" hash alike: 111 * 31 + 98 = 112 * 31 + 67.
    expect(oldId("ob@example.com")).toBe(oldId("pC@example.com"));
    await db.exec(
      `INSERT INTO users (id, email, name) VALUES ('${oldId("pC@example.com")}', 'pC@example.com', 'First')`,
    );
    const id = await signedIn("ob@example.com");
    expect(id).not.toBe(oldId("pC@example.com"));
    expect(await signedIn("pC@example.com")).toBe(oldId("pC@example.com"));
  });

  it("tries another id when a new user's id is taken all the same, and refuses cleanly when that fails too", async () => {
    const taken = "00000000-0000-4000-8000-000000000000";
    const takenId = `usr_${taken.replaceAll("-", "")}`;
    await db.exec(`INSERT INTO users (id, email, name) VALUES ('${takenId}', 'a@example.com', 'A')`);
    const users = createD1UserRepository(env);
    const stored = await users.recordSignIn({ id: takenId, email: "b@example.com", name: "B", group: null });
    expect(stored.id).toMatch(/^usr_[0-9a-f]{32}$/);
    expect(stored.id).not.toBe(takenId);

    vi.spyOn(crypto, "randomUUID").mockReturnValue(taken);
    await expect(
      users.recordSignIn({ id: takenId, email: "c@example.com", name: "C", group: null }),
    ).rejects.toMatchObject({ code: "sign_in_conflict", status: 409 });
    await expect(db.get("SELECT name FROM users WHERE id = ?", takenId)).resolves.toEqual({ name: "A" });
  });
});
