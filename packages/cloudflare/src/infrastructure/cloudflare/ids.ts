/**
 * The id of a new user: random, like managed mode's. Users are found by email, so it needs no link to the address (an
 * id derived from a short hash of the email let one person's address take another's id and lock them out). Users
 * created by earlier versions keep the ids they have.
 */
export function newUserId(): string {
  return `usr_${crypto.randomUUID().replaceAll("-", "")}`;
}

/** Without a database nothing is stored, so the same email must give the same id on every request: a SHA-256 of it. */
export async function emailUserId(email: string): Promise<string> {
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(email)));
  return `usr_${Array.from(digest.subarray(0, 16), (byte) => byte.toString(16).padStart(2, "0")).join("")}`;
}

export function slugify(value: string): string {
  const slug = value
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return slug || `page-${Date.now()}`;
}
