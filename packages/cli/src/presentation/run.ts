import { CliError, exitCodes, toCliError, type ExitCode } from "../application/errors.ts";
import type { ApiClientFactory, CliPorts } from "../application/ports.ts";
import { resolveInvocation, wantsJson } from "./arguments.ts";
import type { Command, CommandContext, CommandOutput } from "./command.ts";
import { commands as registered, versionCommand } from "./commands.ts";
import { commandHelp, rootHelp } from "./help.ts";
import { printFailure, printSuccess } from "./output.ts";

export interface RunOptions {
  ports: CliPorts;
  /** Aborted on Ctrl-C (adapters/node-process.ts). */
  signal: AbortSignal;
  /** The registered commands; tests pass their own. */
  commands?: readonly Command[];
  /** The client of `/api/cli` for commands that talk to the server; without one, such a command fails (exit 1). */
  createApiClient?: ApiClientFactory;
}

const noApiClient: ApiClientFactory = () => {
  throw new CliError("internal", "Unexpected error: this CLI was built without an HTTP client.");
};

function cancelled(): CliError {
  return new CliError("cancelled", "Cancelled.");
}

function isCi(env: Readonly<Record<string, string | undefined>>): boolean {
  const value = env.CI?.trim().toLowerCase();
  return value !== undefined && value !== "" && value !== "0" && value !== "false";
}

/** The command's result, or a `cancelled` error as soon as the signal is aborted, whether or not the command stops. */
function untilAborted(work: () => Promise<CommandOutput> | CommandOutput, signal: AbortSignal): Promise<CommandOutput> {
  if (signal.aborted) return Promise.reject(cancelled());
  return new Promise((resolve, reject) => {
    const onAbort = () => reject(cancelled());
    signal.addEventListener("abort", onAbort, { once: true });
    Promise.resolve()
      .then(work)
      .then(resolve, reject)
      .finally(() => signal.removeEventListener("abort", onAbort));
  });
}

/**
 * Runs one command line and returns its exit code. Everything the CLI prints goes through here: the result on stdout
 * (text, or the JSON envelope with `--json`), errors on stderr (or in the envelope), with secrets redacted.
 */
export async function run(argv: readonly string[], options: RunOptions): Promise<ExitCode> {
  const { ports, signal } = options;
  const commands = options.commands ?? registered;
  const json = wantsJson(argv);
  try {
    const invocation = resolveInvocation(argv, commands);
    const { command, globals } = invocation;
    const context = (target: Command): CommandContext => ({
      args: target === command ? invocation.args : {},
      options: target === command ? invocation.options : {},
      json: globals.json,
      interactive:
        !globals.noInput && !globals.json && ports.io.stdinIsTTY && ports.io.stdoutIsTTY && !isCi(ports.runtime.env),
      signal,
      ports,
      commands,
      api: options.createApiClient ?? noApiClient,
    });
    let output: Promise<CommandOutput> | CommandOutput;
    if (globals.version) output = versionCommand.run(context(versionCommand));
    else if (globals.help && command) output = commandHelp(command);
    else if (!command) output = rootHelp(commands, ports.runtime.cliVersion);
    else output = untilAborted(() => command.run(context(command)), signal);
    printSuccess(ports.io, json, await output);
    return exitCodes.ok;
  } catch (error) {
    const failure = signal.aborted ? cancelled() : toCliError(error);
    printFailure(ports.io, json, failure);
    return failure.exitCode;
  }
}
