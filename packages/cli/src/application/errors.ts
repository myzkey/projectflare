/**
 * The CLI's error codes and exit codes (docs/cli.md#exit-codes). A script reads the exit code, or `error.code` of the
 * JSON envelope; both are part of the CLI's contract and only ever gain new values.
 */
export const exitCodes = {
  ok: 0,
  /** An unexpected failure: a bug, or something the CLI does not know how to report. */
  error: 1,
  /** The command line was wrong: an unknown command or option, a missing or invalid argument. */
  usage: 2,
  /**
   * The configuration or the connection is not usable: a corrupt or invalid file, no profile, no credential store, an
   * origin that is not an https URL.
   */
  config: 3,
  /**
   * No usable credential (not logged in, or the stored token is bound to another origin), or the server refused the
   * API token (401) or the token or its user may not do this (403).
   */
  auth: 4,
  /** The server or the network failed: unreachable, timed out, 5xx, 429, a redirect, an answer that is not JSON. */
  server: 5,
  /** The server refused the request itself: not found (404), a conflict (409), invalid input (400, 413, 415, 422). */
  rejected: 6,
  /** Interrupted with Ctrl-C (SIGINT), as shells report it: 128 + 2. */
  cancelled: 130,
} as const;

export type ExitCode = (typeof exitCodes)[keyof typeof exitCodes];

export type CliErrorCode =
  | "unknown_command"
  | "unknown_option"
  | "invalid_argument"
  | "missing_argument"
  | "invalid_config"
  | "profile_not_found"
  | "credential_storage_unavailable"
  | "unauthenticated"
  | "permission_denied"
  | "not_logged_in"
  | "credential_origin_mismatch"
  | "not_found"
  | "conflict"
  | "invalid_request"
  | "rate_limited"
  | "unavailable"
  | "server_error"
  | "network_error"
  | "timeout"
  | "redirect_refused"
  | "invalid_response"
  | "cancelled"
  | "internal";

const exitCodeOf: Record<CliErrorCode, ExitCode> = {
  unknown_command: exitCodes.usage,
  unknown_option: exitCodes.usage,
  invalid_argument: exitCodes.usage,
  missing_argument: exitCodes.usage,
  invalid_config: exitCodes.config,
  profile_not_found: exitCodes.config,
  credential_storage_unavailable: exitCodes.config,
  unauthenticated: exitCodes.auth,
  permission_denied: exitCodes.auth,
  not_logged_in: exitCodes.auth,
  credential_origin_mismatch: exitCodes.auth,
  not_found: exitCodes.rejected,
  conflict: exitCodes.rejected,
  invalid_request: exitCodes.rejected,
  rate_limited: exitCodes.server,
  unavailable: exitCodes.server,
  server_error: exitCodes.server,
  network_error: exitCodes.server,
  timeout: exitCodes.server,
  redirect_refused: exitCodes.server,
  invalid_response: exitCodes.server,
  cancelled: exitCodes.cancelled,
  internal: exitCodes.error,
};

/**
 * What a script may need to act on a failure of a request to the server, printed as `error.details` with `--json`.
 * Only plain values that hold no secret: never the token, a header other than these, or the response body.
 */
export interface CliErrorDetails {
  /** The HTTP status, when the server answered. */
  status?: number;
  /** The server's error code, `error` of its JSON (`invalid_token`, `task_version_conflict`). */
  serverError?: string;
  /** `x-request-id` of the answer, to find it in the server's log. */
  requestId?: string;
  /** Seconds the server asked to wait (`Retry-After`), on 429 and 503. */
  retryAfterSeconds?: number;
  /** The server's other details of the error, plain values only (strings, numbers, booleans). */
  server?: Readonly<Record<string, string | number | boolean>>;
}

/** A failure the CLI reports itself. Its message is shown to the user, after secrets are redacted (`redact`). */
export class CliError extends Error {
  readonly code: CliErrorCode;
  readonly details?: CliErrorDetails;

  constructor(code: CliErrorCode, message: string, details?: CliErrorDetails) {
    super(message);
    this.name = "CliError";
    this.code = code;
    if (details && Object.keys(details).length) this.details = details;
  }

  get exitCode(): ExitCode {
    return exitCodeOf[this.code];
  }

  get isUsage(): boolean {
    return this.exitCode === exitCodes.usage;
  }
}

/** Any thrown value as a `CliError`; what the CLI does not know becomes `internal`, with the original message. */
export function toCliError(error: unknown): CliError {
  if (error instanceof CliError) return error;
  const message = error instanceof Error ? error.message : String(error);
  return new CliError("internal", `Unexpected error: ${message}`);
}
