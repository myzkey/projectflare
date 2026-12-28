import type { ApiClient, CliPorts, ResolveConnection } from "../application/ports.ts";

export interface OptionDefinition {
  type: "boolean" | "string";
  short?: string;
  description: string;
  /** Shown in help for string options: `--project <id>`. */
  valueName?: string;
}

interface PositionalDefinition {
  name: string;
  description: string;
  required?: boolean;
  /** The last positional only: takes every remaining argument, joined with spaces (`help task list`). */
  variadic?: boolean;
}

export interface CommandContext {
  /** The positional arguments by their name in `positionals`. */
  args: Readonly<Record<string, string | undefined>>;
  /** The command's own options; the global ones (`--json`, `--no-input`) are the fields below. */
  options: Readonly<Record<string, string | boolean | undefined>>;
  json: boolean;
  /**
   * Whether the command may prompt. False with `--no-input` or `--json`, when stdin or stdout is not a terminal, or
   * when `CI` is set: the command must then take everything from its arguments, or fail with a usage error naming
   * the option that is missing.
   */
  interactive: boolean;
  /** Aborted on Ctrl-C. Pass it to every wait (requests, timers, prompts) so the command stops at once. */
  signal: AbortSignal;
  ports: CliPorts;
  commands: readonly Command[];
  /**
   * The API client for `/api/cli`, connecting with `resolveConnection` on its first request. Commands use
   * `serverClient` (presentation/server.ts), which binds `--profile`, `--project` and the signal.
   */
  api(resolveConnection: ResolveConnection): ApiClient;
}

/** A command's result: `data` is printed as the JSON envelope's `data` with `--json`, `text` otherwise. */
export interface CommandOutput {
  data: unknown;
  text: string;
}

export interface Command {
  /** Space-separated words, as typed: `version`, later `task list`. */
  name: string;
  summary: string;
  positionals?: readonly PositionalDefinition[];
  options?: Readonly<Record<string, OptionDefinition>>;
  run(context: CommandContext): Promise<CommandOutput> | CommandOutput;
}

/** Accepted before and after every command. */
export const globalOptions = {
  json: { type: "boolean", description: "Print one JSON document on stdout (docs/cli.md)" },
  "no-input": { type: "boolean", description: "Never prompt; fail when an argument is missing" },
  help: { type: "boolean", short: "h", description: "Show help" },
  version: { type: "boolean", short: "V", description: "Show the version" },
} as const satisfies Record<string, OptionDefinition>;
