/**
 * What the CLI needs from the machine it runs on. Commands and use cases see only these, so they can be tested without a
 * process, and the Node.js adapters (`adapters/`) stay the only code that touches `process`, files, other programs and
 * the network.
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

/** What a person types, for commands that read a secret or prompt (only when the context is `interactive`). */
export interface Input {
  /** All of stdin, as text (`login --token-stdin`). */
  readStdin(signal: AbortSignal): Promise<string>;
  /** Asks one question on stderr and reads one line from the terminal; `hidden` does not echo what is typed. */
  prompt(question: string, options: { hidden: boolean; signal: AbortSignal }): Promise<string>;
}

/**
 * The CLI's own files (docs/cli.md#profiles): the user's configuration (`config.json` in the user configuration
 * directory) and the repository's non-secret `.projectflare.json`. Texts are returned raw; the application parses and
 * validates them (`application/config.ts`).
 */
export interface ConfigFiles {
  /** Where the user's configuration lives, shown by `status` and in errors. */
  readonly userConfigPath: string;
  readUserConfig(): Promise<string | undefined>;
  /** Written atomically, readable by the user only (0600, directory 0700). */
  writeUserConfig(text: string): Promise<void>;
  /** The nearest `.projectflare.json` from the working directory up to the repository root (the directory with `.git`). */
  readRepoConfig(): Promise<{ path: string; text: string } | undefined>;
  /** Writes `.projectflare.json` in the working directory; returns its path. */
  writeRepoConfig(text: string, options: { overwrite: boolean }): Promise<string>;
}

/** Where a token is kept: the macOS Keychain, the Secret Service through libsecret, or a 0600 file (opt-in). */
export type StorageKind = "keychain" | "libsecret" | "file";

/** One credential store. `account` names the credential: the profile and the origin it is bound to. */
export interface SecretStore {
  readonly kind: StorageKind;
  get(account: string, signal: AbortSignal): Promise<string | undefined>;
  /** Stores or replaces the secret. The secret is handed to the store on stdin or in a file, never on a command line. */
  set(account: string, secret: string, signal: AbortSignal): Promise<void>;
  /** True when something was removed. */
  delete(account: string, signal: AbortSignal): Promise<boolean>;
}

export interface SecretStores {
  /** The operating system's store of this machine, or undefined when there is none (Windows, Linux without secret-tool). */
  system(signal: AbortSignal): Promise<SecretStore | undefined>;
  /** A store by kind, to read or delete a credential where a profile says it is. */
  of(kind: StorageKind): SecretStore;
}

export interface CliPorts {
  readonly io: Io;
  readonly runtime: Runtime;
  readonly input: Input;
  readonly config: ConfigFiles;
  readonly secrets: SecretStores;
  /** AI Activity's own files and transport (`projectflare activity`); the other commands never use them. */
  readonly activity?: ActivityPorts;
}

/**
 * AI Activity's files, apart from the CLI's profiles (docs/ai-activity-client.md): `activity.json` (instance,
 * project, on or off) and the client's record (`activity-state.json`), both readable by the user only.
 */
export interface ActivityFiles {
  readonly settingsPath: string;
  readSettings(): Promise<string | undefined>;
  writeSettings(text: string): Promise<void>;
  removeSettings(): Promise<void>;
  /**
   * Reads the record under an exclusive lock (hooks run at once) and writes what `change` returns, or removes it for
   * undefined. Throws when the lock is not had within `waitMs`.
   */
  withState<T>(
    change: (text: string | undefined) => Promise<{ text: string | undefined; result: T }>,
    waitMs: number,
  ): Promise<T>;
}

/** What the server answered a call: its data, or why not and whether the same call may be sent again. */
export type ActivityAnswer = { ok: true; data: unknown } | { ok: false; retry: boolean; code: string; status?: number };

/** Remote MCP (`POST <origin>/mcp`), as a recording token uses it: listing its tools, and the one report tool. */
export interface ActivityTransport {
  call(
    request: { origin: string; token: string; method: "tools/list" | "tools/call"; params: unknown },
    options: { signal: AbortSignal; timeoutMs: number },
  ): Promise<ActivityAnswer>;
}

export interface ActivityPorts {
  readonly files: ActivityFiles;
  readonly transport: ActivityTransport;
  now(): Date;
}

/**
 * Where the CLI talks to and with which API token: the profile or the environment chosen for this run
 * (`resolveConnection` of `application/connection.ts`, docs/cli.md#precedence).
 *
 * `origin` is the normalized origin the token was saved for (`https://host[:port]`, no path, no trailing slash): the
 * token is sent to it only, as `Authorization: Bearer`, and a redirect to any other origin is refused.
 */
export interface Connection {
  /** The instance's origin, `https://pm.example.com`. Requests go to `<origin>/api/cli/...`. */
  readonly origin: string;
  /** The API token (`pft_...`), sent only as `Authorization: Bearer` to that origin. Never printed. */
  readonly token: string;
  /** The project commands use when none is given: `--project`, `.projectflare.json` or the profile's. */
  readonly projectId?: string;
  /** The profile's name; undefined when only environment variables were used. */
  readonly profile?: string;
}

/** What a command passes to `resolveConnection`: its `--profile` and `--project`, and its signal. */
export interface ConnectionRequest {
  /** `--profile`; wins over PROJECTFLARE_PROFILE, the repository file and the default profile. */
  profile?: string;
  /** `--project`; wins over the repository file and the profile. */
  project?: string;
  signal: AbortSignal;
}

/**
 * Resolves the connection when a command first needs the server, so commands that do not (help, version) never fail
 * on a missing profile. A command binds its request: `() => resolveConnection(ports, { profile, project, signal })`.
 * Fails with exit 3 (configuration) or 4 (no usable credential) without contacting the server.
 */
export type ResolveConnection = () => Promise<Connection>;

type ApiMethod = "GET" | "POST" | "PATCH";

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

/**
 * Builds the `ApiClient` of one command from how it finds its connection; bin.ts gives the HTTP client
 * (`createHttpClient`), tests give one over the Worker's `fetch`.
 */
export type ApiClientFactory = (resolveConnection: ResolveConnection) => ApiClient;

/** A path under `/api/cli` from its segments, each encoded: `apiPath("tasks", id, "comments")`. */
export function apiPath(...segments: string[]): string {
  return `/${segments.map((segment) => encodeURIComponent(segment)).join("/")}`;
}
