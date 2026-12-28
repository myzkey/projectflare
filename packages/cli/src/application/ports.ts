/**
 * What the CLI needs from the machine it runs on. Commands and use cases see only these, so they can be tested without a
 * process, and the Node.js adapters (`adapters/`) stay the only code that touches `process`. The connection profiles
 * and credentials (#220) and the HTTP client for `/api/cli` (#221) add their own ports here.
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
