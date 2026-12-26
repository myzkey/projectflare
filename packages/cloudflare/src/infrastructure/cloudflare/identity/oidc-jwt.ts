/**
 * Verifies the OIDC ID token of managed mode (docs/adr/0001-managed-mode-authentication.md): signature with a key of
 * the issuer's JWKS (RS256 or ES256), issuer, audience, expiry, instance, subject and a verified email.
 */
import type { ManagedAuthConfig } from "../env";
import { base64UrlDecode, parseJson } from "./access-jwt";

export type OidcIdentity = { issuer: string; subject: string; email: string; name: string | null };

type Jwk = JsonWebKey & { kid?: string };
type Algorithm = "RS256" | "ES256";
type Key = { algorithm: Algorithm; key: CryptoKey };

const keyCache = new Map<string, { keys: Map<string, Key>; fetchedAt: number }>();
const keyTtlMs = 10 * 60 * 1000;
/** How long after a fetch an unknown key id is just refused: anyone can send one, and each would be a request. */
const keyRefetchMs = 30 * 1000;
/** How far ahead `nbf` and `iat` may be (clocks differ a little). */
const skewSeconds = 60;
/** The longest a token may live: a stolen one is not good for days. */
const maxLifetimeSeconds = 24 * 60 * 60;
/** The claim that names the instance a token is for. */
export const instanceClaim = "pf_instance";

const verifyParams: Record<Algorithm, AlgorithmIdentifier | EcdsaParams> = {
  RS256: { name: "RSASSA-PKCS1-v1_5" },
  ES256: { name: "ECDSA", hash: "SHA-256" },
};

/** The identity in a valid token for this instance, or null (missing, malformed, wrong key or claims, expired). */
export async function verifyOidcJwt(
  token: string | null,
  config: ManagedAuthConfig,
  options: { now?: number; fetcher?: typeof fetch } = {},
): Promise<OidcIdentity | null> {
  if (!token) return null;
  const parts = token.split(".");
  if (parts.length !== 3) return null;
  const [headerPart, payloadPart, signaturePart] = parts as [string, string, string];
  // Only the header (for the key) is read before the signature is verified; the claims are decoded after.
  const header = parseJson(headerPart);
  if (!header || typeof header.kid !== "string") return null;
  if (header.alg !== "RS256" && header.alg !== "ES256") return null;
  const signature = base64UrlDecode(signaturePart);
  if (!signature) return null;

  const key = await signingKey(config.jwksUrl, header.kid, options.fetcher ?? fetch);
  // The key decides the algorithm: a token cannot pick another one for it.
  if (!key || key.algorithm !== header.alg) return null;
  const valid = await crypto.subtle
    .verify(verifyParams[key.algorithm], key.key, signature, new TextEncoder().encode(`${headerPart}.${payloadPart}`))
    .catch(() => false);
  if (!valid) return null;
  const payload = parseJson(payloadPart);
  if (!payload) return null;

  const now = Math.floor((options.now ?? Date.now()) / 1000);
  const audiences = Array.isArray(payload.aud) ? payload.aud : [payload.aud];
  if (payload.iss !== config.issuer || !audiences.includes(config.audience)) return null;
  if (typeof payload.exp !== "number" || payload.exp <= now) return null;
  if (typeof payload.nbf === "number" && payload.nbf > now + skewSeconds) return null;
  if (payload.iat !== undefined && (typeof payload.iat !== "number" || payload.iat > now + skewSeconds)) return null;
  if (payload.exp - (typeof payload.iat === "number" ? payload.iat : now) > maxLifetimeSeconds) return null;
  if (payload[instanceClaim] !== config.instanceId) return null;
  if (typeof payload.sub !== "string" || !payload.sub || payload.sub.length > 255) return null;
  if (typeof payload.email !== "string" || !payload.email.includes("@") || payload.email_verified !== true) {
    return null;
  }
  return {
    issuer: config.issuer,
    subject: payload.sub,
    email: payload.email.trim().toLowerCase(),
    name: typeof payload.name === "string" && payload.name.trim() ? payload.name.trim() : null,
  };
}

async function signingKey(url: string, kid: string, fetcher: typeof fetch): Promise<Key | null> {
  const cached = keyCache.get(url);
  const fresh = cached && Date.now() - cached.fetchedAt < keyTtlMs;
  if (fresh && cached.keys.has(kid)) return cached.keys.get(kid) ?? null;
  if (cached && Date.now() - cached.fetchedAt < keyRefetchMs) return cached.keys.get(kid) ?? null;

  // A key we have not seen may be a rotation: fetch the set again. While that fails, the keys we know stay good.
  const response = await fetcher(url, { signal: AbortSignal.timeout(5000) }).catch(() => null);
  const body = response?.ok ? ((await response.json().catch(() => null)) as { keys?: Jwk[] } | null) : null;
  if (!body || !Array.isArray(body.keys)) return cached?.keys.get(kid) ?? null;
  const keys = new Map<string, Key>();
  for (const jwk of body.keys) {
    if (!jwk.kid || (jwk.use && jwk.use !== "sig")) continue;
    const imported = await importKey(jwk).catch(() => null);
    if (imported) keys.set(jwk.kid, imported);
  }
  keyCache.set(url, { keys, fetchedAt: Date.now() });
  return keys.get(kid) ?? null;
}

async function importKey(jwk: Jwk): Promise<Key | null> {
  // Only the fields of a public key: a JWKS that also lists private parts is not trusted with them.
  if (jwk.kty === "RSA" && (!jwk.alg || jwk.alg === "RS256") && jwk.n && jwk.e) {
    const key = await crypto.subtle.importKey(
      "jwk",
      { kty: "RSA", n: jwk.n, e: jwk.e, alg: "RS256", ext: true },
      { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
      false,
      ["verify"],
    );
    return { algorithm: "RS256", key };
  }
  if (jwk.kty === "EC" && jwk.crv === "P-256" && (!jwk.alg || jwk.alg === "ES256") && jwk.x && jwk.y) {
    const key = await crypto.subtle.importKey(
      "jwk",
      { kty: "EC", crv: "P-256", x: jwk.x, y: jwk.y, ext: true },
      { name: "ECDSA", namedCurve: "P-256" },
      false,
      ["verify"],
    );
    return { algorithm: "ES256", key };
  }
  return null;
}

/** For tests: forget fetched signing keys. */
export function clearOidcKeyCache() {
  keyCache.clear();
}
