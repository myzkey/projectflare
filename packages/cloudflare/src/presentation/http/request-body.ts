import { ApplicationError } from "@projectflare/core/domain/errors";

/**
 * The request's JSON body, which must be an object: anything else (broken JSON, null, a number, an array) is the
 * caller's mistake, `400 invalid_json`, never a 500. The type is what the route expects to read from it; each field
 * is still checked where it is used.
 */
export async function readJsonObject<T = Record<string, unknown>>(request: Request): Promise<T> {
  let body: unknown;
  try {
    body = JSON.parse(await request.text());
  } catch {
    throw new ApplicationError("invalid_json", 400);
  }
  if (!body || typeof body !== "object" || Array.isArray(body)) throw new ApplicationError("invalid_json", 400);
  return body as T;
}

/** A body that may be left out: an empty, broken or non-object body reads as no fields. */
export async function readOptionalJsonObject<T = Record<string, unknown>>(request: Request): Promise<Partial<T>> {
  return readJsonObject<T>(request).catch(() => ({}));
}
