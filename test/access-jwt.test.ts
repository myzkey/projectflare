import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  clearAccessKeyCache,
  verifyAccessJwt,
} from "../packages/cloudflare/src/infrastructure/cloudflare/identity/access-jwt";

const config = { teamDomain: "team.cloudflareaccess.com", audience: "aud_123" };
const now = Date.UTC(2026, 11, 1);

const encode = (value: unknown) => Buffer.from(JSON.stringify(value)).toString("base64url");

async function setup() {
  const pair = (await crypto.subtle.generateKey(
    { name: "RSASSA-PKCS1-v1_5", modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: "SHA-256" },
    true,
    ["sign", "verify"],
  )) as CryptoKeyPair;
  const jwk = { ...(await crypto.subtle.exportKey("jwk", pair.publicKey)), kid: "key_1" };
  let fetches = 0;
  const fetcher = (async (url: string) => {
    fetches += 1;
    expect(url).toBe("https://team.cloudflareaccess.com/cdn-cgi/access/certs");
    return Response.json({ keys: [jwk] });
  }) as unknown as typeof fetch;
  const sign = async (claims: Record<string, unknown>, kid = "key_1") => {
    const unsigned = `${encode({ alg: "RS256", kid })}.${encode(claims)}`;
    const signature = await crypto.subtle.sign(
      "RSASSA-PKCS1-v1_5",
      pair.privateKey,
      new TextEncoder().encode(unsigned),
    );
    return `${unsigned}.${Buffer.from(signature).toString("base64url")}`;
  };
  return { sign, fetcher, fetches: () => fetches };
}

const validClaims = {
  aud: ["aud_123"],
  iss: "https://team.cloudflareaccess.com",
  exp: now / 1000 + 600,
  email: "dev@example.com",
};

describe("verifyAccessJwt", () => {
  beforeEach(() => clearAccessKeyCache());

  it("returns the identity of a valid token and caches the signing keys", async () => {
    const { sign, fetcher, fetches } = await setup();
    const token = await sign(validClaims);

    await expect(verifyAccessJwt(token, config, { now, fetcher })).resolves.toEqual({
      email: "dev@example.com",
      name: null,
      groups: [],
    });
    await verifyAccessJwt(token, config, { now, fetcher });
    expect(fetches()).toBe(1);
  });

  it.each([
    ["another audience", { aud: ["other"] }],
    ["another issuer", { iss: "https://evil.cloudflareaccess.com" }],
    ["an expired token", { exp: now / 1000 - 1 }],
    ["no email", { email: undefined }],
  ])("refuses %s", async (_name, override) => {
    const { sign, fetcher } = await setup();
    await expect(verifyAccessJwt(await sign({ ...validClaims, ...override }), config, { now, fetcher })).resolves.toBe(
      null,
    );
  });

  it("refuses a tampered payload, an unknown key and a missing token", async () => {
    const { sign, fetcher } = await setup();
    const [header, , signature] = (await sign(validClaims)).split(".");
    const forged = `${header}.${encode({ ...validClaims, email: "admin@example.com" })}.${signature}`;

    await expect(verifyAccessJwt(forged, config, { now, fetcher })).resolves.toBe(null);
    await expect(verifyAccessJwt(await sign(validClaims, "key_2"), config, { now, fetcher })).resolves.toBe(null);
    await expect(verifyAccessJwt(null, config, { now, fetcher })).resolves.toBe(null);
    await expect(verifyAccessJwt("not.a.jwt", config, { now, fetcher })).resolves.toBe(null);
  });

  describe("with a key it does not know", () => {
    beforeEach(() => void vi.useFakeTimers({ now, toFake: ["Date"] }));
    afterEach(() => void vi.useRealTimers());

    it("fetches the keys again for a rotation, but not for every token somebody makes up", async () => {
      const { sign, fetcher, fetches } = await setup();
      await verifyAccessJwt(await sign(validClaims), config, { now, fetcher });
      for (const kid of ["a", "b", "c"]) await verifyAccessJwt(await sign(validClaims, kid), config, { now, fetcher });
      expect(fetches()).toBe(1);
      vi.setSystemTime(now + 31_000);
      await verifyAccessJwt(await sign(validClaims, "a"), config, { now, fetcher });
      expect(fetches()).toBe(2);
    });

    it("refuses the token when the keys cannot be fetched", async () => {
      const { sign } = await setup();
      const fetcher = vi.fn().mockRejectedValue(new Error("network"));
      await expect(verifyAccessJwt(await sign(validClaims), config, { now, fetcher })).resolves.toBe(null);
    });
  });
});
