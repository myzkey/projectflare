/**
 * Verifies the Cloudflare Access JWT (`Cf-Access-Jwt-Assertion`) so the user's email cannot be forged by a request
 * that reaches the Worker without passing through Access (for example on its workers.dev hostname).
 */
export type AccessJwtConfig = { teamDomain: string; audience: string };

export type AccessIdentity = { email: string; name: string | null; groups: string[] };

type Jwk = JsonWebKey & { kid?: string };

const keyCache = new Map<string, { keys: Map<string, CryptoKey>; fetchedAt: number }>();
const keyTtlMs = 10 * 60 * 1000;
/** How long after a fetch an unknown key id is just refused: anyone can send one, and each would be a request. */
const keyRefetchMs = 30 * 1000;

export function accessJwtConfig(env: { ACCESS_TEAM_DOMAIN?: string; ACCESS_AUD?: string }): AccessJwtConfig | null {
  const teamDomain = env.ACCESS_TEAM_DOMAIN?.trim()
    .replace(/^https?:\/\//, "")
    .replace(/\/+$/, "");
  const audience = env.ACCESS_AUD?.trim();
  return teamDomain && audience ? { teamDomain, audience } : null;
}

/** The identity in a valid token, or null when the token is missing, malformed, expired or not for this app. */
export async function verifyAccessJwt(
  token: string | null,
  config: AccessJwtConfig,
  options: { now?: number; fetcher?: typeof fetch } = {},
): Promise<AccessIdentity | null> {
  if (!token) return null;
  const parts = token.split(".");
  if (parts.length !== 3) return null;
  const [headerPart, payloadPart, signaturePart] = parts as [string, string, string];
  // Only the header (for the key) is read before the signature is verified; the claims are decoded after.
  const header = parseJson(headerPart);
  if (!header || header.alg !== "RS256" || typeof header.kid !== "string") return null;
  const signature = base64UrlDecode(signaturePart);
  if (!signature) return null;

  const key = await signingKey(config.teamDomain, header.kid, options.fetcher ?? fetch);
  if (!key) return null;
  const valid = await crypto.subtle
    .verify("RSASSA-PKCS1-v1_5", key, signature, new TextEncoder().encode(`${headerPart}.${payloadPart}`))
    .catch(() => false);
  if (!valid) return null;
  const payload = parseJson(payloadPart);
  if (!payload) return null;

  const nowSeconds = Math.floor((options.now ?? Date.now()) / 1000);
  const audiences = Array.isArray(payload.aud) ? payload.aud : [payload.aud];
  if (!audiences.includes(config.audience)) return null;
  if (payload.iss !== `https://${config.teamDomain}`) return null;
  if (typeof payload.exp !== "number" || payload.exp < nowSeconds) return null;
  if (typeof payload.nbf === "number" && payload.nbf > nowSeconds + 60) return null;
  if (typeof payload.email !== "string" || !payload.email) return null;

  return {
    email: payload.email,
    name: typeof payload.name === "string" ? payload.name : null,
    groups: Array.isArray(payload.groups)
      ? payload.groups.filter((group): group is string => typeof group === "string")
      : [],
  };
}

async function signingKey(teamDomain: string, kid: string, fetcher: typeof fetch): Promise<CryptoKey | null> {
  const cached = keyCache.get(teamDomain);
  const fresh = cached && Date.now() - cached.fetchedAt < keyTtlMs;
  if (fresh && cached.keys.has(kid)) return cached.keys.get(kid) ?? null;

  if (cached && Date.now() - cached.fetchedAt < keyRefetchMs) return null;

  // A key we have not seen may be a rotation: fetch the set again. While that fails, the keys we know stay good.
  const response = await fetcher(`https://${teamDomain}/cdn-cgi/access/certs`, {
    signal: AbortSignal.timeout(5000),
  }).catch(() => null);
  if (!response?.ok) return cached?.keys.get(kid) ?? null;
  const body = (await response.json()) as { keys?: Jwk[] };
  const keys = new Map<string, CryptoKey>();
  for (const jwk of body.keys ?? []) {
    if (!jwk.kid || jwk.kty !== "RSA") continue;
    keys.set(
      jwk.kid,
      await crypto.subtle.importKey("jwk", jwk, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["verify"]),
    );
  }
  keyCache.set(teamDomain, { keys, fetchedAt: Date.now() });
  return keys.get(kid) ?? null;
}

/** For tests: forget fetched signing keys. */
export function clearAccessKeyCache() {
  keyCache.clear();
}

export function parseJson(part: string): Record<string, unknown> | null {
  const bytes = base64UrlDecode(part);
  if (!bytes) return null;
  try {
    const value: unknown = JSON.parse(new TextDecoder().decode(bytes));
    return value && typeof value === "object" ? (value as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

/** The bytes of a base64url string, or null when it is not one (a token anyone can send must not throw). */
export function base64UrlDecode(value: string): Uint8Array<ArrayBuffer> | null {
  if (!/^[A-Za-z0-9_-]*={0,2}$/.test(value)) return null;
  let binary: string;
  try {
    binary = atob(
      value
        .replace(/-/g, "+")
        .replace(/_/g, "/")
        .padEnd(Math.ceil(value.length / 4) * 4, "="),
    );
  } catch {
    return null;
  }
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
  return bytes;
}
