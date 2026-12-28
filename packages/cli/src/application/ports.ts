/**
 * What the CLI needs from the machine it runs on. Commands and use cases see only these, so they can be tested without a
 * process, and the Node.js adapters (`adapters/`) stay the only code that touches `process` and the network.
 */
export interface Io {
  /** Results: the text a person or a script asked for, or the JSON document with `--json`. */
  stdout(text: string): void;
  /** Diagnostics: errors, warnings and progress. Never parsed by scripts. */
  stderr(text: string): void;
  readonly stdinIsTTY: boolean;
  readonly stdoutIsTTY: boolean;
}

export interface Runtime {
  /** The CLI's own version, from its package.json at build time. */
  readonly cliVersion: string;
  readonly nodeVersion: string;
  readonly platform: string;
  readonly arch: string;
  readonly env: Readonly<Record<string, string | undefined>>;
}

export interface CliPorts {
  readonly io: Io;
  readonly runtime: Runtime;
}

/** Where the CLI talks to and with which API token: the profile or the environment chosen for this run (#220). */
export interface Connection {
  /** The instance's origin, `https://pm.example.com`. Requests go to `<origin>/api/cli/...`. */
  readonly origin: string;
  /** The API token (`pft_...`), sent only as `Authorization: Bearer` to that origin. Never printed. */
  readonly token: string;
  /** The project commands use when none is given. */
  readonly projectId?: string;
}

/**
 * Resolves the connection when a command first needs the server, so commands that do not (help, version) never fail
 * on a missing profile. Fails with a configuration error (exit 3) when there is none. Built by #220.
 */
export type ResolveConnection = () => Promise<Connection>;

export type ApiMethod = "GET" | "POST" | "PATCH";

export interface ApiRequest {
  method: ApiMethod;
  /** Under `/api/cli`, starting with `/`, its segments already encoded (`apiPath`): `/projects/prj_a/tasks`. */
  path: string;
  query?: Readonly<Record<string, string | number | undefined>>;
  /** Sent as JSON; only with POST and PATCH. */
  body?: unknown;
  /** The command's signal (Ctrl-C): aborts the request and any wait before a retry. */
  signal: AbortSignal;
}

export interface ApiResponse {
  status: number;
  /** The parsed JSON body. */
  body: unknown;
  /** A response header, by lower-case name: `x-task-cursor`, `x-request-id`. */
  header(name: string): string | null;
}

/**
 * The REST API under `/api/cli` (docs/api-cli.md). A successful (2xx) JSON answer is returned; everything else (an
 * HTTP error, the network, a timeout, a redirect, an answer that is not JSON) is thrown as a `CliError` with its exit
 * code (docs/cli.md#errors-of-the-server). Adapter: `adapters/http-client.ts`.
 */
export interface ApiClient {
  request(request: ApiRequest): Promise<ApiResponse>;
}

/** A path under `/api/cli` from its segments, each encoded: `apiPath("tasks", id, "comments")`. */
export function apiPath(...segments: string[]): string {
  return `/${segments.map((segment) => encodeURIComponent(segment)).join("/")}`;
}
