import type { Cursor } from "@projectflare/core/ports/pagination";

/**
 * How a REST list asks for a page (docs/architecture.md, "Lists and pages"). The values are passed on as sent: the
 * use case reads `limit` with `listLimit`, which holds each list's default and maximum, so none sits here.
 */

/** `?limit=` as sent, or null. */
export function limitParam(url: URL): string | null {
  return url.searchParams.get("limit");
}

/** `?before=<created_at>&beforeId=<id>` asks for items older than that one (newest first); null unless both are set. */
function beforeCursorParam(url: URL): Cursor | null {
  const createdAt = url.searchParams.get("before");
  const id = url.searchParams.get("beforeId");
  return createdAt && id ? { createdAt, id } : null;
}

/** `?limit=` and `?before=&beforeId=`, for a list paged newest first. */
export function pageParams(url: URL): { limit: string | null; before: Cursor | null } {
  return { limit: limitParam(url), before: beforeCursorParam(url) };
}
