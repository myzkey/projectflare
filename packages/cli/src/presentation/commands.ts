import { CliError } from "../application/errors.ts";
import { activityCommands } from "./activity-commands.ts";
import { describeVersion } from "../application/version.ts";
import type { Command } from "./command.ts";
import { commentCommands } from "./comment-commands.ts";
import { commandHelp, rootHelp } from "./help.ts";
import { profileCommands } from "./profile-commands.ts";
import { projectCommands } from "./project-commands.ts";
import { taskCommands } from "./task-commands.ts";
import { wikiCommands } from "./wiki-commands.ts";

/** `projectflare version`, and `--version` anywhere on the command line. */
export const versionCommand: Command = {
  name: "version",
  summary: "Show the CLI version",
  run({ ports }) {
    const info = describeVersion(ports.runtime);
    return { data: info, text: `${info.name} ${info.version}` };
  },
};

const helpCommand: Command = {
  name: "help",
  summary: "Show help for a command",
  positionals: [{ name: "command", description: "The command, for example 'version'", variadic: true }],
  run({ args, commands, ports }) {
    if (!args.command) return rootHelp(commands, ports.runtime.cliVersion);
    const command = commands.find((candidate) => candidate.name === args.command);
    if (!command) throw new CliError("unknown_command", `Unknown command '${args.command}'.`);
    return commandHelp(command);
  },
};

/**
 * Every command of the CLI. A command is registered by adding it here; its name, arguments and options are then
 * validated, shown in the help and given `--json`, `--no-input` and Ctrl-C handling by `run`.
 */
export const commands: readonly Command[] = [
  helpCommand,
  versionCommand,
  ...profileCommands,
  ...projectCommands,
  ...taskCommands,
  ...commentCommands,
  ...wikiCommands,
  ...activityCommands,
];
