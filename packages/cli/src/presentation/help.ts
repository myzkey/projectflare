import { type Command, type CommandOutput, globalOptions, type OptionDefinition } from "./command.ts";

function usageOf(command: Command): string {
  const positionals = (command.positionals ?? []).map((p) => {
    const name = p.variadic ? `${p.name}...` : p.name;
    return p.required ? `<${name}>` : `[${name}]`;
  });
  const options = Object.keys(command.options ?? {}).length ? ["[options]"] : [];
  return ["projectflare", command.name, ...positionals, ...options].join(" ");
}

function flagOf(name: string, option: OptionDefinition): string {
  const long = option.type === "string" ? `--${name} <${option.valueName ?? "value"}>` : `--${name}`;
  return option.short ? `-${option.short}, ${long}` : long;
}

function table(rows: readonly (readonly [string, string])[]): string[] {
  const width = Math.max(...rows.map(([left]) => left.length));
  return rows.map(([left, right]) => `  ${left.padEnd(width)}  ${right}`);
}

function optionRows(options: Readonly<Record<string, OptionDefinition>>) {
  return Object.entries(options).map(([name, option]) => [flagOf(name, option), option.description] as const);
}

function optionData(options: Readonly<Record<string, OptionDefinition>>) {
  return Object.entries(options).map(([name, option]) => ({
    name,
    ...(option.short ? { short: option.short } : {}),
    type: option.type,
    description: option.description,
  }));
}

export function rootHelp(commands: readonly Command[], version: string): CommandOutput {
  const lines = [
    `projectflare ${version}: the ProjectFlare command-line client`,
    "",
    "Usage:",
    "  projectflare <command> [options]",
    "",
    "Commands:",
    ...table(commands.map((command) => [command.name, command.summary])),
    "",
    "Global options:",
    ...table(optionRows(globalOptions)),
    "",
    "Run 'projectflare help <command>' for a command's arguments and options.",
    "Exit codes: 0 success, 1 unexpected error, 2 usage, 3 configuration, 4 token refused or not allowed,",
    "  5 server or network, 6 request refused by the server, 130 cancelled (docs/cli.md).",
  ];
  return {
    text: lines.join("\n"),
    data: {
      usage: "projectflare <command> [options]",
      commands: commands.map((command) => ({ name: command.name, summary: command.summary })),
      options: optionData(globalOptions),
    },
  };
}

export function commandHelp(command: Command): CommandOutput {
  const positionals = command.positionals ?? [];
  const options = command.options ?? {};
  const lines = [
    command.summary,
    "",
    "Usage:",
    `  ${usageOf(command)}`,
    ...(positionals.length
      ? [
          "",
          "Arguments:",
          ...table(positionals.map((p) => [p.name, p.description + (p.required ? "" : " (optional)")])),
        ]
      : []),
    ...(Object.keys(options).length ? ["", "Options:", ...table(optionRows(options))] : []),
    "",
    "Global options:",
    ...table(optionRows(globalOptions)),
  ];
  return {
    text: lines.join("\n"),
    data: {
      name: command.name,
      summary: command.summary,
      usage: usageOf(command),
      arguments: positionals.map((p) => ({ name: p.name, required: p.required === true, description: p.description })),
      options: optionData(options),
    },
  };
}
