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

const cutOff = new WeakMap<Request, ApplicationError>();

/**
 * The 413 of a request whose body ran past its limit while it was read, if it did: the reader may have turned that
 * error into another one (broken JSON, an empty body), but the answer is still 413.
 */
export const bodyCutOff = (request: Request): ApplicationError | undefined => cutOff.get(request);

/**
 * The request, refused (413) when its body is larger than `limit`. The size is the declared one, which HTTP holds
 * the sender to. A body sent without one (chunked) is not read here, before the caller is known: it is counted as
 * the route reads it, and the read fails with 413 past the limit. Only its first chunk is awaited, so that an empty
 * body is dropped.
 */
export async function withLimitedBody(request: Request, limit: number): Promise<Request> {
  const tooLarge = () => new ApplicationError("request_too_large", 413, { limit });
  const declared = request.headers.get("content-length");
  if (declared !== null && Number(declared) > limit) throw tooLarge();
  if (declared !== null || !request.body) return request;

  const { method, headers, url } = request;
  const reader = request.body.getReader();
  const first = await reader.read();
  if (first.done) return new Request(url, { method, headers });

  let next: Uint8Array | undefined = first.value;
  let size = 0;
  const body = new ReadableStream<Uint8Array>({
    async pull(controller) {
      const chunk = next ?? (await reader.read()).value;
      next = undefined;
      if (!chunk) return controller.close();
      size += chunk.byteLength;
      if (size > limit) {
        const error = tooLarge();
        cutOff.set(limited, error);
        await reader.cancel();
        return controller.error(error);
      }
      controller.enqueue(chunk);
    },
    cancel: (reason) => reader.cancel(reason),
  });
  const limited = new Request(url, { method, headers, body, duplex: "half" } as RequestInit);
  return limited;
}
