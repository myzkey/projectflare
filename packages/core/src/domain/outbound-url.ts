import { ApplicationError } from "./errors";
import { type Brand, type HttpUrl, maxUrlLength, parseHttpUrl } from "./values";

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

/** An https URL to a public host that requests may be sent to later (a webhook, a notification channel). */
export type OutboundUrl = HttpUrl & Brand<string, "OutboundUrl">;

/**
 * The URL to save for later requests, trimmed: a string of Text, public, and https, since the URL itself is often
 * the secret. Save the value returned, never the one sent. 400 `code` (with `field` when given) otherwise.
 */
export function checkOutboundUrl(value: unknown, code: string, field?: string): OutboundUrl {
  const refuse = (): never => {
    throw new ApplicationError(code, 400, field ? { field } : undefined);
  };
  if (typeof value !== "string") return refuse();
  let url: string;
  try {
    url = parseHttpUrl(value, { field: field ?? "url", max: maxUrlLength });
  } catch {
    return refuse();
  }
  if (!isPublicUrl(url) || new URL(url).protocol !== "https:") refuse();
  return url as OutboundUrl;
}

/**
 * A webhook URL as it is shown: its host only. Whoever has the whole URL of a Slack or similar webhook can post with
 * it, so after it is saved it is not given out again.
 */
export function maskedUrl(value: string): string {
  return URL.canParse(value) ? `${new URL(value).origin}/…` : "…";
}
