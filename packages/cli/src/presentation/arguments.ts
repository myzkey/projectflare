import { parseArgs, type ParseArgsOptionsConfig } from "node:util";
import { CliError } from "../application/errors.ts";
import { type Command, globalOptions, type OptionDefinition } from "./command.ts";

interface GlobalFlags {
  json: boolean;
  noInput: boolean;
  help: boolean;
  version: boolean;
}

export interface Invocation {
  /** Undefined when only global options were given (`projectflare`, `projectflare --version`). */
  command?: Command;
  globals: GlobalFlags;
  args: Record<string, string | undefined>;
  options: Record<string, string | boolean | undefined>;
}

/** Arguments are echoed in errors shortened, and redacted by the output (`redact`). */
function quote(value: string): string {
  return `'${value.length > 40 ? `${value.slice(0, 40)}…` : value}'`;
}

function toParseConfig(options: Readonly<Record<string, OptionDefinition>>): ParseArgsOptionsConfig {
  return Object.fromEntries(
    Object.entries(options).map(([name, option]) => [
      name,
      option.short ? { type: option.type, short: option.short } : { type: option.type },
    ]),
  );
}

/** node:util's errors as the CLI's, without the values of options: `--token=…` is reported as `--token`. */
function parse(args: string[], options: Readonly<Record<string, OptionDefinition>>, allowPositionals: boolean) {
  try {
    return parseArgs({ args, options: toParseConfig(options), allowPositionals, strict: true });
  } catch (error) {
    const code = (error as { code?: string }).code;
    const message = error instanceof Error ? error.message : String(error);
    const named = /'([^']*)'/.exec(message)?.[1]?.split("=")[0] ?? "";
    if (code === "ERR_PARSE_ARGS_UNKNOWN_OPTION")
      throw new CliError("unknown_option", `Unknown option ${quote(named)}.`);
    if (code === "ERR_PARSE_ARGS_UNEXPECTED_POSITIONAL")
      throw new CliError("invalid_argument", `Unexpected argument ${quote(named)}.`);
    if (code === "ERR_PARSE_ARGS_INVALID_OPTION_VALUE") {
      const option = /--?[\w-]+/.exec(message)?.[0] ?? "an option";
      throw new CliError("invalid_argument", `Invalid value for ${quote(option)}.`);
    }
    throw error;
  }
}

function globalsOf(values: Record<string, unknown>): GlobalFlags {
  return {
    json: values.json === true,
    noInput: values["no-input"] === true,
    help: values.help === true,
    version: values.version === true,
  };
}

/** The longest command whose words start `words`: `task list` before `task`. */
function findCommand(words: readonly string[], commands: readonly Command[]): Command | undefined {
  return commands
    .filter((command) => {
      const name = command.name.split(" ");
      return name.every((word, index) => words[index] === word);
    })
    .sort((a, b) => b.name.split(" ").length - a.name.split(" ").length)[0];
}

/**
 * Splits the command line into the command and its arguments. Global options may come before or after the command;
 * the command's words are the first arguments that are not options; everything after them is parsed strictly
 * against the global options and the command's own, so an unknown option is an error and not silently ignored.
 */
export function resolveInvocation(argv: readonly string[], commands: readonly Command[]): Invocation {
  const start = argv.findIndex((arg) => !arg.startsWith("-") || arg === "-" || arg === "--");
  const leading = start === -1 ? [...argv] : argv.slice(0, start);
  const leadingGlobals = globalsOf(parse(leading, globalOptions, false).values);
  if (start === -1 || argv[start] === "--") {
    parse([...argv], globalOptions, false);
    return { globals: leadingGlobals, args: {}, options: {} };
  }

  const words: string[] = [];
  for (const arg of argv.slice(start)) {
    if (arg.startsWith("-")) break;
    words.push(arg);
  }
  const command = findCommand(words, commands);
  if (!command) {
    // `--help`/`--version` still win, so `projectflare whatever --help` shows the help instead of failing.
    if (leadingGlobals.help || leadingGlobals.version) return { globals: leadingGlobals, args: {}, options: {} };
    throw new CliError("unknown_command", `Unknown command ${quote(argv[start] ?? "")}.`);
  }

  const rest = [...leading, ...argv.slice(start + command.name.split(" ").length)];
  const own = command.options ?? {};
  const positionals = command.positionals ?? [];
  const parsed = parse(rest, { ...globalOptions, ...own }, true);
  const globals = globalsOf(parsed.values);
  const options = Object.fromEntries(Object.keys(own).map((name) => [name, parsed.values[name] as string | boolean]));
  if (globals.help || globals.version) return { command, globals, args: {}, options };

  const variadic = positionals.at(-1)?.variadic === true;
  if (!variadic && parsed.positionals.length > positionals.length) {
    throw new CliError(
      "invalid_argument",
      `Unexpected argument ${quote(parsed.positionals[positionals.length] ?? "")}.`,
    );
  }
  const missing = positionals.find((p, index) => p.required && parsed.positionals[index] === undefined);
  if (missing) throw new CliError("missing_argument", `Missing argument <${missing.name}>.`);
  const args = Object.fromEntries(
    positionals.map((p, index) => {
      const value = p.variadic ? parsed.positionals.slice(index).join(" ") || undefined : parsed.positionals[index];
      return [p.name, value];
    }),
  );
  return { command, globals, args, options };
}

/**
 * Whether the output is JSON, decided from the raw command line, so an error found while parsing it (an unknown
 * option, say) is reported in the format the caller asked for.
 */
export function wantsJson(argv: readonly string[]): boolean {
  const end = argv.indexOf("--");
  return (end === -1 ? argv : argv.slice(0, end)).includes("--json");
}
