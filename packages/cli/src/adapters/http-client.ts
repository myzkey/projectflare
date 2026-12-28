import { CliError, type CliErrorCode, type CliErrorDetails } from "../application/errors.ts";
import type { ApiClient, ApiRequest, ApiResponse, Connection, ResolveConnection } from "../application/ports.ts";

/**
 * The REST API under `/api/cli` over the global `fetch` (docs/cli.md#transport). Every request carries the API token
 * as `Authorization: Bearer` to the connection's origin and to nothing else: redirects are refused, never followed.
 * Answers other than a 2xx JSON one become a `CliError` that names the server's error code and safe details only,
 * never the token, the request's headers or the response body. Only GET is retried, on a network failure, 429 and
 * 503, a bounded number of times; POST and PATCH are sent once.
 */
export interface HttpClientOptions {
  resolveConnection: ResolveConnection;
  /** The fetch to call; the global one by default (tests give the Worker's). */
  fetch?: (input: string, init: RequestInit) => Promise<Response>;
  /** Per attempt, until the whole body is read. Default 30 s. */
  timeoutMs?: number;
  /** How many times a GET is tried again. Default 2. */
  retries?: number;
  /** The first wait before a retry, doubled each time, when the server gives no `Retry-After`. Default 500 ms. */
  retryDelayMs?: number;
  /** A longer `Retry-After` is not waited for: the error is reported at once, with the seconds. Default 10. */
  maxRetryAfterSeconds?: number;
  userAgent?: string;
  /** Waits before a retry; rejects when the signal aborts. Tests replace it. */
  sleep?: (ms: number, signal: AbortSignal) => Promise<void>;
}

const prefix = "/api/cli";
// The server's error codes are snake_case words (responses.ts jsonError); anything else is not echoed.
const serverCodePattern = /^[a-z][a-z0-9_]{0,63}$/;
const detailKeyPattern = /^[A-Za-z][A-Za-z0-9_]{0,63}$/;
const requestIdPattern = /^[A-Za-z0-9_.:-]{1,100}$/;
// 503s that a retry does not change: the instance is read-only, not provisioned, or has no database.
const lastingUnavailable = new Set(["instance_read_only", "instance_not_provisioned", "database_required"]);

export function createHttpClient(options: HttpClientOptions): ApiClient {
  const fetchImpl = options.fetch ?? ((input, init) => fetch(input, init));
  const timeoutMs = options.timeoutMs ?? 30_000;
  const retries = options.retries ?? 2;
  const retryDelayMs = options.retryDelayMs ?? 500;
  const maxRetryAfter = options.maxRetryAfterSeconds ?? 10;
  const sleep = options.sleep ?? wait;
  let connection: Promise<{ base: string; token: string }> | undefined;
  const connect = () => (connection ??= options.resolveConnection().then(checkConnection));

  return {
    async request(request) {
      if (request.signal.aborted) throw cancelled();
      const { base, token } = await connect();
      const url = urlOf(base, request);
      const send = () => attempt(fetchImpl, url, token, request, timeoutMs, options.userAgent);
      for (let tries = 0; ; tries++) {
        try {
          return await send();
        } catch (error) {
          const delay = request.method === "GET" && tries < retries ? retryDelay(error, tries) : null;
          if (delay === null) throw error;
          await sleep(delay, request.signal).catch(() => {
            throw cancelled();
          });
        }
      }
    },
  };

  /** How long to wait before trying again, or null when this failure is not retried. */
  function retryDelay(error: unknown, tries: number): number | null {
    if (!(error instanceof CliError)) return null;
    const retryable =
      error.code === "network_error" ||
      error.code === "rate_limited" ||
      (error.code === "unavailable" && !lastingUnavailable.has(error.details?.serverError ?? ""));
    if (!retryable) return null;
    const after = error.details?.retryAfterSeconds;
    if (after === undefined) return retryDelayMs * 2 ** tries;
    return after <= maxRetryAfter ? after * 1000 : null;
  }
}

/** The origin must be https (http only to this machine, for development) and carry no credentials of its own. */
function checkConnection(connection: Connection): { base: string; token: string } {
  let url: URL;
  try {
    url = new URL(connection.origin);
  } catch {
    throw new CliError("invalid_config", "The server origin is not a URL; it looks like https://pm.example.com.");
  }
  if (url.username || url.password) {
    throw new CliError("invalid_config", "The server origin must not contain a user name or password.");
  }
  const loopback = ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
  if (url.protocol !== "https:" && !(url.protocol === "http:" && loopback)) {
    throw new CliError(
      "invalid_config",
      "The server origin must use https:// (http:// only for localhost), so the API token is never sent in clear.",
    );
  }
  // A token is printable ASCII without spaces; anything else would make fetch fail with the header in its message.
  if (!/^[\x21-\x7e]{1,1024}$/.test(connection.token)) {
    throw new CliError("invalid_config", "The API token is empty or contains characters a token cannot have.");
  }
  return { base: `${url.origin}${prefix}`, token: connection.token };
}

function urlOf(base: string, request: ApiRequest): string {
  if (!request.path.startsWith("/") || request.path.startsWith("//")) {
    throw new CliError("internal", "Unexpected error: an API path must start with a single '/'.");
  }
  const url = new URL(`${base}${request.path}`);
  for (const [name, value] of Object.entries(request.query ?? {})) {
    if (value !== undefined) url.searchParams.set(name, String(value));
  }
  return url.toString();
}

async function attempt(
  fetchImpl: NonNullable<HttpClientOptions["fetch"]>,
  url: string,
  token: string,
  request: ApiRequest,
  timeoutMs: number,
  userAgent: string | undefined,
): Promise<ApiResponse> {
  const timeout = AbortSignal.timeout(timeoutMs);
  const signal = AbortSignal.any([request.signal, timeout]);
  const failed = (error: unknown): CliError => {
    if (request.signal.aborted) return cancelled();
    if (timeout.aborted) return new CliError("timeout", `The server did not answer within ${timeoutMs / 1000} s.`);
    if (error instanceof CliError) return error;
    return new CliError("network_error", `Could not reach the server${causeOf(error)}.`);
  };
  const hasBody = request.method !== "GET" && request.body !== undefined;
  const headers: Record<string, string> = { authorization: `Bearer ${token}`, accept: "application/json" };
  if (hasBody) headers["content-type"] = "application/json";
  if (userAgent) headers["user-agent"] = userAgent;

  let response: Response;
  let text: string;
  try {
    response = await fetchImpl(url, {
      method: request.method,
      headers,
      body: hasBody ? JSON.stringify(request.body) : undefined,
      // Never follow: a redirect could take the Authorization header to another origin.
      redirect: "manual",
      signal,
    });
    if (response.type === "opaqueredirect" || (response.status >= 300 && response.status < 400)) {
      await response.body?.cancel().catch(() => undefined);
      throw new CliError(
        "redirect_refused",
        `The server answered with a redirect (HTTP ${response.status || "3xx"}), which the CLI does not follow. ` +
          "Check the origin; behind Cloudflare Access, /api/cli/ needs a Bypass application.",
        response.status ? { status: response.status } : undefined,
      );
    }
    text = await response.text();
  } catch (error) {
    throw failed(error);
  }

  const requestId = safeRequestId(response.headers.get("x-request-id"));
  const header = (name: string) => response.headers.get(name);
  if (response.ok) {
    const type = response.headers.get("content-type") ?? "";
    const body = text === "" ? null : parseJson(text);
    if ((text !== "" && !/\bjson\b/i.test(type)) || body === undefined) {
      throw new CliError(
        "invalid_response",
        `The server's answer is not JSON (HTTP ${response.status}). Is the origin a ProjectFlare instance, and does ` +
          "Cloudflare Access bypass /api/cli/?",
        { status: response.status, ...(requestId ? { requestId } : {}) },
      );
    }
    return { status: response.status, body, header };
  }
  throw errorOf(response.status, parseJson(text), requestId, retryAfterOf(header("retry-after")));
}

/** A non-2xx answer as the CLI's error: its class from the status, its details from `{ "error": code, ...details }`. */
function errorOf(
  status: number,
  body: unknown,
  requestId: string | undefined,
  retryAfterSeconds: number | undefined,
): CliError {
  const fields = body && typeof body === "object" && !Array.isArray(body) ? (body as Record<string, unknown>) : {};
  const serverError =
    typeof fields.error === "string" && serverCodePattern.test(fields.error) ? fields.error : undefined;
  const server: Record<string, string | number | boolean> = {};
  for (const [key, value] of Object.entries(fields).slice(0, 20)) {
    if (key === "error" || key === "requestId" || !detailKeyPattern.test(key)) continue;
    if (typeof value === "string") server[key] = value.length > 200 ? `${value.slice(0, 200)}…` : value;
    else if (typeof value === "number" || typeof value === "boolean") server[key] = value;
  }
  const id = requestId ?? safeRequestId(typeof fields.requestId === "string" ? fields.requestId : null);
  const details: CliErrorDetails = {
    status,
    ...(serverError ? { serverError } : {}),
    ...(id ? { requestId: id } : {}),
    ...(retryAfterSeconds !== undefined && (status === 429 || status === 503) ? { retryAfterSeconds } : {}),
    ...(Object.keys(server).length ? { server } : {}),
  };
  const tail = `(${serverError ? `${serverError}, ` : ""}HTTP ${status}${id ? `, request ${id}` : ""})`;
  const [cliCode, message] = classify(status, serverError, retryAfterSeconds);
  return new CliError(cliCode, `${message} ${tail}.`, details);
}

function classify(
  status: number,
  serverError: string | undefined,
  retryAfter: number | undefined,
): [CliErrorCode, string] {
  if (status === 401) {
    return serverError === "token_required"
      ? ["unauthenticated", "The server needs an API token"]
      : ["unauthenticated", "The server refused the API token: it is unknown, expired or revoked, or its user left"];
  }
  if (status === 403) {
    if (serverError === "token_read_only") {
      return ["permission_denied", "The API token is read only; this needs a token with write access"];
    }
    if (serverError) return ["permission_denied", "Not allowed for the token's user"];
    // Not ProjectFlare's JSON: most likely Cloudflare Access in front of /api/cli/.
    return ["permission_denied", "Access was refused before ProjectFlare; does Cloudflare Access bypass /api/cli/?"];
  }
  if (status === 404) return ["not_found", "Not found, or not reachable with this token"];
  if (status === 409) return ["conflict", "The change conflicts with the current state on the server"];
  if (status === 429) {
    return [
      "rate_limited",
      `Too many requests; try again${retryAfter !== undefined ? ` in ${retryAfter} s` : " later"}`,
    ];
  }
  if (status === 503) {
    if (serverError === "instance_read_only") return ["unavailable", "The instance is read-only; changes are refused"];
    if (serverError === "instance_not_provisioned") return ["unavailable", "The instance is not provisioned yet"];
    return ["unavailable", "The server is unavailable"];
  }
  if (status >= 500) return ["server_error", "The server failed"];
  return ["invalid_request", "The server rejected the request"];
}

/** JSON, or undefined when the text is not JSON. */
function parseJson(text: string): unknown {
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return undefined;
  }
}

function safeRequestId(value: string | null): string | undefined {
  return value && requestIdPattern.test(value) ? value : undefined;
}

/** `Retry-After` in seconds: a number of seconds or an HTTP date; undefined when absent or unreadable. */
function retryAfterOf(value: string | null): number | undefined {
  if (value === null || value.trim() === "") return undefined;
  if (/^\d+$/.test(value.trim())) return Number(value.trim());
  const date = Date.parse(value);
  return Number.isNaN(date) ? undefined : Math.max(0, Math.ceil((date - Date.now()) / 1000));
}

/** The system's error code of a network failure (`ECONNREFUSED`), never its message (it may hold the URL). */
function causeOf(error: unknown): string {
  let current: unknown = error;
  for (let depth = 0; depth < 4 && current && typeof current === "object"; depth++) {
    const code = (current as { code?: unknown }).code;
    if (typeof code === "string" && /^[A-Z][A-Z0-9_]{1,40}$/.test(code)) return ` (${code})`;
    current = (current as { cause?: unknown }).cause;
  }
  return "";
}

function cancelled(): CliError {
  return new CliError("cancelled", "Cancelled.");
}

function wait(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal.aborted) return reject(signal.reason);
    const onAbort = () => {
      clearTimeout(timer);
      reject(signal.reason);
    };
    const timer = setTimeout(() => {
      signal.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    signal.addEventListener("abort", onAbort, { once: true });
  });
}
