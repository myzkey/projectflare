const jsonHeaders = {
  "content-type": "application/json; charset=utf-8",
  "cache-control": "no-store",
  "x-content-type-options": "nosniff",
};

export function jsonError(error: string, status: number, details?: Record<string, unknown>): Response {
  const response = json(details ? { error, ...details } : { error }, status);
  // The rate limit counts per minute (wrangler.toml).
  if (status === 429) response.headers.set("retry-after", "60");
  return response;
}

export function json(data: unknown, status = 200): Response {
  if (data instanceof Response) return data;
  return new Response(JSON.stringify(camelCaseKeys(data)), { status, headers: jsonHeaders });
}

/** JSON as it is, keys included: for backups, whose rows keep the database's column names (docs/backup.md). */
export function rawJson(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), { status, headers: jsonHeaders });
}

export function htmlResponse(markup: string, status = 200): Response {
  return new Response(markup, {
    status,
    headers: {
      "content-type": "text/html; charset=utf-8",
      "cache-control": "no-store",
    },
  });
}

/**
 * Renames snake_case keys to camelCase, deeply. Runs on every REST response, so it uses plain loops
 * and remembers converted keys instead of running a regex per key (docs/reviews/capacity-2026-12-28.md).
 */
function camelCaseKeys(value: unknown): unknown {
  if (Array.isArray(value)) {
    const out: unknown[] = [];
    for (let index = 0; index < value.length; index++) out.push(camelCaseKeys(value[index]));
    return out;
  }
  if (!value || typeof value !== "object" || value instanceof Date) return value;
  const source = value as Record<string, unknown>;
  const out: Record<string, unknown> = {};
  const keys = Object.keys(source);
  for (let index = 0; index < keys.length; index++) {
    const key = keys[index]!;
    // Plain assignment is safe: no key converts to "__proto__" ("__proto__" itself becomes "_Proto__").
    out[toCamelCase(key)] = camelCaseKeys(source[key]);
  }
  return out;
}

// Keys come mostly from column names, but nested JSON can carry any key: bound the cache.
const camelCaseCacheLimit = 4096;
const camelCaseCache = new Map<string, string>();

function toCamelCase(key: string): string {
  if (key.indexOf("_") === -1) return key;
  const cached = camelCaseCache.get(key);
  if (cached !== undefined) return cached;
  // Same result as key.replace(/_([a-z])/g, upper): an underscore followed by a-z becomes that letter in upper case.
  let result = "";
  const length = key.length;
  for (let index = 0; index < length; index++) {
    const code = key.charCodeAt(index);
    if (code === 95 && index + 1 < length) {
      const next = key.charCodeAt(index + 1);
      if (next >= 97 && next <= 122) {
        result += String.fromCharCode(next - 32);
        index++;
        continue;
      }
    }
    result += key[index];
  }
  if (camelCaseCache.size >= camelCaseCacheLimit) camelCaseCache.clear();
  camelCaseCache.set(key, result);
  return result;
}
