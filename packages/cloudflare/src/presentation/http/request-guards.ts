import { ApplicationError } from "@projectflare/core/domain/errors";
import type { Env } from "../../infrastructure/cloudflare/env";

const changes = (method: string) => method !== "GET" && method !== "HEAD" && method !== "OPTIONS";

/**
 * Refuses a change that another site made the signed-in person's browser send (CSRF): Cloudflare Access signs in by
 * cookie, so such a request arrives as theirs. Browsers say where a request comes from in Sec-Fetch-Site, or, on
 * plain http, in Origin. A request with neither is not from a browser (a script with a service token).
 */
export function refuseCrossSite(request: Request) {
  if (!changes(request.method)) return;
  const site = request.headers.get("sec-fetch-site");
  const origin = request.headers.get("origin");
  const same = site ? site === "same-origin" || site === "none" : !origin || origin === new URL(request.url).origin;
  if (!same) throw new ApplicationError("cross_site_request", 403);
}

/** A change's body is JSON, or a form where a file is uploaded: the types a page of another site cannot send as-is. */
export function requireContentType(request: Request, path: string) {
  // In Workers an empty body is not null, so its length tells (withLimitedBody drops an empty one without a length).
  if (!changes(request.method) || !request.body || request.headers.get("content-length") === "0") return;
  const type = request.headers.get("content-type")?.split(";")[0]?.trim().toLowerCase();
  const expected = path.endsWith("/attachments") ? "multipart/form-data" : "application/json";
  if (type !== expected) throw new ApplicationError("unsupported_media_type", 415, { expected });
}

/**
 * Refuses (429) a caller past the RATE_LIMITER binding's limit; without the binding there is none. The counters are
 * per Cloudflare location and approximate: this stops floods and runaway scripts, it is not a quota. They are shared
 * by every Worker of the account that uses the same namespace, so the host is part of the key.
 */
export async function limitRate(request: Request, env: Env, caller: string) {
  if (!env.RATE_LIMITER) return;
  const { success } = await env.RATE_LIMITER.limit({ key: `${new URL(request.url).host}:${caller}` });
  if (!success) throw new ApplicationError("rate_limited", 429);
}

/** Who sends a request that nobody has signed in to yet: its address, as Cloudflare saw it. */
export const callerAddress = (request: Request) => request.headers.get("cf-connecting-ip") ?? "unknown";

/**
 * The ports of a feature kept in the database, or 503 `database_required` where there is none: the composition
 * root's demo (no database) has no adapter for it (infrastructure/adapters.ts).
 */
export function requireStored<T>(ports: T | null): T {
  if (ports === null) throw new ApplicationError("database_required", 503);
  return ports;
}
