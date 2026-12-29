import { ApplicationError } from "@projectflare/core/domain/errors";
import { bodyCutOff } from "./request-limits";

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
    throw bodyCutOff(request) ?? new ApplicationError("invalid_json", 400);
  }
  if (!body || typeof body !== "object" || Array.isArray(body)) throw new ApplicationError("invalid_json", 400);
  return body as T;
}

/** A body that may be left out: an empty, broken or non-object body reads as no fields; one past the limit is 413. */
export async function readOptionalJsonObject<T = Record<string, unknown>>(request: Request): Promise<Partial<T>> {
  return readJsonObject<T>(request).catch(() => {
    const cut = bodyCutOff(request);
    if (cut) throw cut;
    return {};
  });
}

/**
 * The fields a body may send in either spelling, camelCase or snake_case (docs/api-cli.md, "Field names"): read them
 * with `field` and `hasField`, never as `body.x ?? body.x_y` by hand. A field is sent when the body has the key
 * (`Object.hasOwn`), even as null; when both spellings are sent, the camelCase one is read. Every other field takes its
 * camelCase name only, read as `body.x`.
 */
export function field<B extends object, K extends keyof B & string>(body: B, name: K): B[K] | undefined {
  if (Object.hasOwn(body, name)) return body[name];
  const snake = snakeCaseOf(name);
  return Object.hasOwn(body, snake) ? ((body as Record<string, unknown>)[snake] as B[K]) : undefined;
}

/** Whether the body sends the field, in either spelling (see `field`). */
export function hasField<B extends object>(body: B, name: keyof B & string): boolean {
  return Object.hasOwn(body, name) || Object.hasOwn(body, snakeCaseOf(name));
}

/** dueOn → due_on. */
function snakeCaseOf(name: string): string {
  return name.replace(/[A-Z]/g, (letter) => `_${letter.toLowerCase()}`);
}
