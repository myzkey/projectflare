import { maxAttachmentBytes } from "@projectflare/core/domain/attachment";
import { ApplicationError } from "@projectflare/core/domain/errors";

const mebibyte = 1024 * 1024;

/**
 * The largest request body a path takes, checked before anything reads it: a Worker has 128 MB of memory, and the
 * webhooks are read before their caller is known. A webhook is stored as one row, which D1 limits to 2 MB.
 */
export function maxBodyBytes(path: string): number {
  if (/^\/api\/(tasks|wiki)\/[^/]+\/attachments$/.test(path)) return maxAttachmentBytes + mebibyte;
  if (path === "/api/github/webhook" || path.startsWith("/api/webhooks/")) return 2 * mebibyte;
  // A restored file, or a page of rows (docs/backup.md).
  if (path === "/api/system/restore/file") return maxAttachmentBytes + mebibyte;
  if (path.startsWith("/api/system/restore/")) return 16 * mebibyte;
  return 4 * mebibyte;
}

/**
 * The request, refused (413) when its body is larger than `limit`. The size is the declared one, which HTTP holds
 * the sender to; a body sent without one (chunked) is read here, and no further than the limit.
 */
export async function withLimitedBody(request: Request, limit: number): Promise<Request> {
  const tooLarge = () => new ApplicationError("request_too_large", 413, { limit });
  const declared = request.headers.get("content-length");
  if (declared !== null && Number(declared) > limit) throw tooLarge();
  if (declared !== null || !request.body) return request;

  const chunks: Uint8Array[] = [];
  let size = 0;
  const reader = request.body.getReader();
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > limit) {
      await reader.cancel();
      throw tooLarge();
    }
    chunks.push(value);
  }
  const { method, headers, url } = request;
  return new Request(url, { method, headers, body: size ? new Blob(chunks as BlobPart[]) : undefined });
}
