/**
 * What a secret token is for, read from its start: a person can tell an API token (`pft_`) from an invitation link
 * (`pfi_`) or a generic webhook's intake token (`pfl_`), and a secret scanner can recognize them.
 */
export const secretTokenPrefixes = { generic: "pfl_", apiToken: "pft_", invitation: "pfi_" } as const;
export type SecretTokenKind = keyof typeof secretTokenPrefixes;

/** A new secret of the kind: its prefix and 24 random bytes as hex. Only its hash is stored. */
export function createSecretToken(kind: SecretTokenKind): string {
  const bytes = new Uint8Array(24);
  crypto.getRandomValues(bytes);
  return `${secretTokenPrefixes[kind]}${arrayBufferToHex(bytes.buffer)}`;
}

/** A generic webhook's intake token (`pfl_`). */
export function createApiToken(): string {
  return createSecretToken("generic");
}

export async function sha256Hex(value: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return arrayBufferToHex(digest);
}

export async function verifyGitHubSignature(
  rawBody: string,
  signature: string | null,
  secret: string,
): Promise<boolean> {
  if (!signature?.startsWith("sha256=")) return false;

  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey("raw", encoder.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, [
    "sign",
  ]);
  const digest = await crypto.subtle.sign("HMAC", key, encoder.encode(rawBody));
  const expected = `sha256=${arrayBufferToHex(digest)}`;
  return timingSafeEqual(expected, signature);
}

/** Random bytes as hex: an id that cannot be guessed. */
export function randomHex(byteCount = 16): string {
  const bytes = new Uint8Array(byteCount);
  crypto.getRandomValues(bytes);
  return arrayBufferToHex(bytes.buffer);
}

/**
 * An organization's GitHub webhook secret. HMAC needs the secret itself to check a delivery, and the installation
 * has no key to encrypt stored secrets with, so it is not stored: it is derived from the installation's
 * GITHUB_WEBHOOK_SECRET and a random value kept per organization (making a new one rotates the secret). The database
 * alone does not give it away. The derivation key is itself derived, so an organization's secret is never a valid
 * signature made with GITHUB_WEBHOOK_SECRET.
 */
export async function deriveGitHubWebhookSecret(rootSecret: string, integrationId: string, nonce: string) {
  const derivationKey = await hmacHex(rootSecret, "projectflare:github-organization-webhook-secret:v1");
  return `pfgh_${await hmacHex(derivationKey, `${integrationId}:${nonce}`)}`;
}

async function hmacHex(secret: string, message: string): Promise<string> {
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey("raw", encoder.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, [
    "sign",
  ]);
  return arrayBufferToHex(await crypto.subtle.sign("HMAC", key, encoder.encode(message)));
}

function arrayBufferToHex(buffer: ArrayBuffer): string {
  return [...new Uint8Array(buffer)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

/** Compares two strings in time that does not depend on where they differ. */
export function timingSafeEqual(left: string, right: string): boolean {
  if (left.length !== right.length) return false;

  let mismatch = 0;
  for (let index = 0; index < left.length; index += 1) {
    mismatch |= left.charCodeAt(index) ^ right.charCodeAt(index);
  }
  return mismatch === 0;
}
