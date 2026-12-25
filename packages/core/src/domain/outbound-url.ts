import { ApplicationError } from "./errors";

const privateSuffixes = [".localhost", ".local", ".localdomain", ".internal", ".intranet", ".lan", ".home.arpa"];

/**
 * Whether a URL that somebody typed in may be sent a request: a public host by name, without a user or password.
 * Addresses are refused in every spelling (the URL parser turns 0x7f.1 into 127.0.0.1 first), since cloud metadata
 * and internal services are reached that way. A name can still resolve to a private address; Workers have no route
 * to one.
 */
export function isPublicUrl(value: string): boolean {
  if (!URL.canParse(value)) return false;
  const url = new URL(value);
  if (url.protocol !== "https:" && url.protocol !== "http:") return false;
  if (url.username || url.password) return false;
  const host = url.hostname.toLowerCase().replace(/\.$/, "");
  if (!host.includes(".") || host.startsWith("[") || /^[\d.]+$/.test(host)) return false;
  return !privateSuffixes.some((suffix) => host.endsWith(suffix));
}

/** The URL to save for later requests, trimmed: public, and https, since the URL itself is often the secret. */
export function checkOutboundUrl(value: string, code: string): string {
  const url = value.trim();
  if (url.length > 2000 || !isPublicUrl(url) || new URL(url).protocol !== "https:")
    throw new ApplicationError(code, 400);
  return url;
}

/**
 * A webhook URL as it is shown: its host only. Whoever has the whole URL of a Slack or similar webhook can post with
 * it, so after it is saved it is not given out again.
 */
export function maskedUrl(value: string): string {
  return URL.canParse(value) ? `${new URL(value).origin}/…` : "…";
}
