import type { CliError, CliErrorDetails } from "../application/errors.ts";
import type { Io } from "../application/ports.ts";
import { redact } from "../application/redact.ts";
import type { CommandOutput } from "./command.ts";

/**
 * The JSON envelope printed with `--json` (docs/cli.md#json-output): exactly one document per run, on stdout, for
 * success and failure alike, so a script parses one stream and checks `ok` (or the exit code).
 */
export type Envelope =
  | { ok: true; data: unknown }
  | { ok: false; error: { code: string; message: string; details?: CliErrorDetails } };

function line(text: string): string {
  return text.endsWith("\n") ? text : `${text}\n`;
}

export function printSuccess(io: Io, json: boolean, output: CommandOutput): void {
  if (json) io.stdout(line(JSON.stringify({ ok: true, data: output.data } satisfies Envelope)));
  else if (output.text) io.stdout(line(output.text));
}

/** Errors go to stderr as text, or into the envelope on stdout with `--json`; their message is always redacted. */
export function printFailure(io: Io, json: boolean, error: CliError): void {
  const message = redact(error.message);
  if (json) {
    // Details hold plain values only (errors.ts); their strings are redacted like the message.
    const details = error.details && (JSON.parse(redact(JSON.stringify(error.details))) as CliErrorDetails);
    const failure = { code: error.code, message, ...(details ? { details } : {}) };
    io.stdout(line(JSON.stringify({ ok: false, error: failure } satisfies Envelope)));
    return;
  }
  io.stderr(line(`projectflare: ${message}`));
  if (error.isUsage) io.stderr("Run 'projectflare --help' for usage.\n");
}
