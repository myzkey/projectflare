import { CliError, type CliErrorCode } from "./errors.ts";

/**
 * The values the CLI keeps in its own configuration, each checked in one place whatever it comes from (a flag, an
 * environment variable, a file). `code` is the error to raise: `invalid_argument` for what was typed, `invalid_config`
 * for what was read from a file or the environment.
 */

const loopbackHosts = new Set(["localhost", "127.0.0.1", "[::1]"]);

export interface OriginOptions {
  /** `--allow-insecure-localhost`: accept `http://` for localhost, 127.0.0.1 and [::1] only. */
  allowInsecureLocalhost: boolean;
  code: CliErrorCode;
  /** Where the value came from, for the message: `--url`, `PROJECTFLARE_URL`, a file's path. */
  source: string;
}

/**
 * An instance's origin, normalized (`https://host[:port]`, lower-case host, no default port, no path): what a token is
 * bound to and the only place it is sent. HTTPS only, but for loopback addresses when explicitly allowed. No user
 * name or password, no path, query or fragment, so two spellings of one instance are one origin.
 */
export function parseOrigin(input: string, options: OriginOptions): string {
  const invalid = (reason: string) => new CliError(options.code, `${options.source}: ${reason}`);
  let url: URL;
  try {
    url = new URL(input.trim());
  } catch {
    throw invalid("not a URL. Give the instance's address, for example https://pm.example.com.");
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") throw invalid("only https:// URLs are accepted.");
  if (url.username || url.password) throw invalid("the URL must not contain a user name or password.");
  if ((url.pathname !== "/" && url.pathname !== "") || url.search || url.hash) {
    throw invalid("give the instance's origin only (https://host[:port]), without a path, query or fragment.");
  }
  if (url.protocol === "http:") {
    if (!loopbackHosts.has(url.hostname)) {
      throw invalid("only https:// URLs are accepted; a token is never sent over plain HTTP.");
    }
    if (!options.allowInsecureLocalhost) {
      throw invalid("http:// is accepted for localhost only with --allow-insecure-localhost.");
    }
  }
  return url.origin;
}

const profileName = /^[A-Za-z0-9][A-Za-z0-9_.-]{0,63}$/;

/** A profile's name: letters, digits, `_`, `.`, `-`, at most 64, starting with a letter or a digit. */
export function parseProfileName(input: string, code: CliErrorCode, source: string): string {
  if (!profileName.test(input)) {
    throw new CliError(
      code,
      `${source}: a profile name has 1 to 64 letters, digits, '_', '.' or '-' and starts with a letter or digit.`,
    );
  }
  return input;
}

const projectId = /^[A-Za-z0-9_-]{1,128}$/;

/** A project's id, as the server gives it (`projectflare project list`, the project's URL). */
export function parseProjectId(input: string, code: CliErrorCode, source: string): string {
  if (!projectId.test(input)) {
    throw new CliError(code, `${source}: a project id has 1 to 128 letters, digits, '_' or '-'.`);
  }
  return input;
}

const tokenShape = /^[\x21-\x7e]{8,4096}$/;

/**
 * An API token as typed or piped: surrounding whitespace removed, then one printable word. Its value never appears in
 * the error, and the messages avoid `token: ...`, which `redact` would take for a secret.
 */
export function parseToken(input: string, source: string): string {
  const token = input.trim();
  if (!token) throw new CliError("missing_argument", `No token was given (${source}).`);
  if (!tokenShape.test(token)) {
    throw new CliError(
      "invalid_argument",
      `The token (${source}) is not an API token: one line of printable characters, as shown once when it was created.`,
    );
  }
  return token;
}

/** How a command line names a task: its key (`PRO-12`), its number in the command's project (`12`), or its id. */
export type TaskArgument = { key: string } | { number: number } | { id: string };

const taskKeyShape = /^[A-Za-z][A-Za-z0-9]*-[0-9]+$/;
const taskNumberShape = /^[0-9]{1,9}$/;
const taskIdShape = /^[A-Za-z0-9_-]{1,128}$/;

/** What a task argument names; the server decides whether such a task exists (exit 6 when not). */
export function parseTaskArgument(input: string, source: string): TaskArgument {
  const value = input.trim();
  if (taskKeyShape.test(value)) return { key: value.toUpperCase() };
  if (taskNumberShape.test(value) && Number(value) > 0) return { number: Number(value) };
  if (taskIdShape.test(value)) return { id: value };
  throw new CliError("invalid_argument", `${source}: give the task's key (PRO-12), its number (12) or its id.`);
}
