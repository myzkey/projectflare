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
  // 3 (configuration), 4 (authentication) and 5 (server or network) are reserved for #220 and #221.
  /** Interrupted with Ctrl-C (SIGINT), as shells report it: 128 + 2. */
  cancelled: 130,
} as const;

export type ExitCode = (typeof exitCodes)[keyof typeof exitCodes];

export type CliErrorCode =
  | "unknown_command"
  | "unknown_option"
  | "invalid_argument"
  | "missing_argument"
  | "cancelled"
  | "internal";

const exitCodeOf: Record<CliErrorCode, ExitCode> = {
  unknown_command: exitCodes.usage,
  unknown_option: exitCodes.usage,
  invalid_argument: exitCodes.usage,
  missing_argument: exitCodes.usage,
  cancelled: exitCodes.cancelled,
  internal: exitCodes.error,
};

/** A failure the CLI reports itself. Its message is shown to the user, after secrets are redacted (`redact`). */
export class CliError extends Error {
  readonly code: CliErrorCode;

  constructor(code: CliErrorCode, message: string) {
    super(message);
    this.name = "CliError";
    this.code = code;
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
