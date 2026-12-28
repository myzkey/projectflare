import { describe, expect, it } from "vitest";
import { CliError } from "../packages/cli/src/application/errors.ts";
import type { CliPorts } from "../packages/cli/src/application/ports.ts";
import { redact } from "../packages/cli/src/application/redact.ts";
import { listenForInterrupt } from "../packages/cli/src/adapters/node-process.ts";
import type { Command, CommandContext } from "../packages/cli/src/presentation/command.ts";
import { commands as registered } from "../packages/cli/src/presentation/commands.ts";
import type { Envelope } from "../packages/cli/src/presentation/output.ts";
import { run } from "../packages/cli/src/presentation/run.ts";

// The conventions every command gets from `run` (docs/cli.md): stdout for results, stderr for diagnostics, one JSON
// envelope with --json, the exit code table, strict arguments, Ctrl-C, and no secrets in what is printed.

interface Terminal {
  stdin?: boolean;
  stdout?: boolean;
  env?: Record<string, string>;
}

function ports({ stdin = true, stdout = true, env = {} }: Terminal = {}) {
  const out: string[] = [];
  const err: string[] = [];
  const value: CliPorts = {
    io: { stdout: (text) => out.push(text), stderr: (text) => err.push(text), stdinIsTTY: stdin, stdoutIsTTY: stdout },
    runtime: { cliVersion: "1.2.3", nodeVersion: "v26.14.0", platform: "linux", arch: "x64", env },
    // The conventions need no configuration or credentials (test/cli-profiles.test.ts covers those).
    input: { readStdin: async () => "", prompt: async () => "" },
    config: {
      userConfigPath: "/nonexistent/config.json",
      readUserConfig: async () => undefined,
      writeUserConfig: async () => {},
      readRepoConfig: async () => undefined,
      writeRepoConfig: async () => "/nonexistent/.projectflare.json",
    },
    secrets: {
      system: async () => undefined,
      of: () => {
        throw new Error("no credential store in these tests");
      },
    },
  };
  return { value, stdout: () => out.join(""), stderr: () => err.join("") };
}

const seen: CommandContext[] = [];
const echo: Command = {
  name: "task get",
  summary: "Get a task",
  positionals: [{ name: "id", description: "The task", required: true }],
  options: {
    project: { type: "string", description: "The project", valueName: "id" },
    all: { type: "boolean", description: "All" },
  },
  run(context) {
    seen.push(context);
    return { data: { id: context.args.id, project: context.options.project ?? null }, text: `task ${context.args.id}` };
  },
};
const failing = (error: unknown): Command => ({
  name: "fail",
  summary: "Fails",
  run() {
    throw error;
  },
});
const testCommands = [...registered, echo];

async function invoke(
  argv: string[],
  options: { commands?: Command[]; terminal?: Terminal; signal?: AbortSignal } = {},
) {
  const io = ports(options.terminal);
  const code = await run(argv, {
    ports: io.value,
    signal: options.signal ?? new AbortController().signal,
    commands: options.commands ?? testCommands,
  });
  return { code, stdout: io.stdout(), stderr: io.stderr() };
}

function envelope(stdout: string): Envelope {
  expect(stdout.endsWith("\n")).toBe(true);
  expect(stdout.trim().split("\n")).toHaveLength(1);
  return JSON.parse(stdout) as Envelope;
}

describe("cli: help and version", () => {
  it.each([["--version"], ["-V"], ["version"], ["task", "get", "1", "--version"]])(
    "%s prints the version",
    async (...argv) => {
      const result = await invoke(argv);
      expect(result).toEqual({ code: 0, stdout: "projectflare 1.2.3\n", stderr: "" });
    },
  );

  it("--version --json prints the version envelope", async () => {
    const result = await invoke(["--version", "--json"]);
    expect(result.code).toBe(0);
    expect(result.stderr).toBe("");
    expect(envelope(result.stdout)).toEqual({
      ok: true,
      data: { name: "projectflare", version: "1.2.3", node: "v26.14.0", platform: "linux-x64" },
    });
  });

  it.each([[[]], [["--help"]], [["-h"]], [["help"]]])("%j prints the help on stdout", async (argv) => {
    const result = await invoke(argv);
    expect(result.code).toBe(0);
    expect(result.stderr).toBe("");
    expect(result.stdout).toContain("Usage:\n  projectflare <command> [options]");
    expect(result.stdout).toContain("task get");
    expect(result.stdout).toContain("--json");
  });

  it("shows a command's help with --help or `help <command>`", async () => {
    for (const argv of [
      ["task", "get", "--help"],
      ["help", "task", "get"],
      ["task", "get", "-h"],
    ]) {
      const result = await invoke(argv);
      expect(result.code).toBe(0);
      expect(result.stdout).toContain("projectflare task get <id> [options]");
      expect(result.stdout).toContain("--project <id>");
    }
  });

  it("--help --json describes the commands", async () => {
    const result = await invoke(["--help", "--json"]);
    const parsed = envelope(result.stdout);
    expect(parsed.ok).toBe(true);
    expect(parsed.ok && parsed.data).toMatchObject({
      usage: "projectflare <command> [options]",
      commands: expect.arrayContaining([{ name: "task get", summary: "Get a task" }]),
    });
  });
});

describe("cli: arguments", () => {
  it("passes positionals by name and the command's options; global options go anywhere", async () => {
    seen.length = 0;
    const result = await invoke(["--no-input", "task", "get", "T-1", "--project", "p1"]);
    expect(result).toEqual({ code: 0, stdout: "task T-1\n", stderr: "" });
    expect(seen[0]?.args).toEqual({ id: "T-1" });
    expect(seen[0]?.options).toEqual({ project: "p1", all: undefined });
    expect(seen[0]?.interactive).toBe(false);
  });

  it.each([
    [["nope"], "unknown_command", "Unknown command 'nope'."],
    [["--bogus"], "unknown_option", "Unknown option '--bogus'."],
    [["task", "get", "1", "--bogus"], "unknown_option", "Unknown option '--bogus'."],
    [["task", "get"], "missing_argument", "Missing argument <id>."],
    [["task", "get", "1", "2"], "invalid_argument", "Unexpected argument '2'."],
    [["task", "get", "1", "--project"], "invalid_argument", "Invalid value for '--project'."],
    [["task", "get", "1", "--all=yes"], "invalid_argument", "Invalid value for '--all'."],
    [["help", "nope"], "unknown_command", "Unknown command 'nope'."],
  ])("%j is a usage error (exit 2) on stderr", async (argv, code, message) => {
    const text = await invoke(argv);
    expect(text.code).toBe(2);
    expect(text.stdout).toBe("");
    expect(text.stderr).toBe(`projectflare: ${message}\nRun 'projectflare --help' for usage.\n`);

    const json = await invoke([...argv, "--json"]);
    expect(json.code).toBe(2);
    expect(json.stderr).toBe("");
    expect(envelope(json.stdout)).toEqual({ ok: false, error: { code, message } });
  });

  it("reports --json errors as JSON even when parsing fails before it", async () => {
    const result = await invoke(["--bogus", "--json"]);
    expect(envelope(result.stdout)).toMatchObject({ ok: false, error: { code: "unknown_option" } });
  });

  it("treats arguments after -- as positionals, never as --json", async () => {
    const result = await invoke(["task", "get", "--", "--json"]);
    expect(result).toEqual({ code: 0, stdout: "task --json\n", stderr: "" });
  });
});

describe("cli: errors and secrets", () => {
  it("never echoes an option's value", async () => {
    const result = await invoke(["task", "get", "1", "--token=pft_abcdef123456"]);
    expect(result.code).toBe(2);
    expect(result.stderr).toContain("Unknown option '--token'.");
    expect(result.stderr).not.toContain("pft_abcdef");
  });

  it("redacts tokens that end up in arguments", async () => {
    for (const argv of [["pft_abcdef123456"], ["task", "get", "1", "pft_abcdef123456"]]) {
      const result = await invoke([...argv, "--json"]);
      expect(result.stdout).not.toContain("abcdef");
      expect(result.stdout).toContain("pft_[redacted]");
    }
  });

  it("reports an unexpected error as exit 1 without its secrets or stack", async () => {
    const error = new Error(
      "fetch https://me:hunter2@pm.example.com failed: Authorization: Bearer pft_s3cr3t token=abc",
    );
    const text = await invoke(["fail"], { commands: [failing(error)] });
    expect(text.code).toBe(1);
    expect(text.stdout).toBe("");
    expect(text.stderr).toBe(
      "projectflare: Unexpected error: fetch https://[redacted]@pm.example.com failed: Authorization: Bearer [redacted] token=[redacted]\n",
    );
    expect(text.stderr).not.toMatch(/hunter2|s3cr3t|abc\b|at .*\.ts/);

    const json = await invoke(["fail", "--json"], { commands: [failing("boom")] });
    expect(json.code).toBe(1);
    expect(envelope(json.stdout)).toEqual({
      ok: false,
      error: { code: "internal", message: "Unexpected error: boom" },
    });
  });

  it("keeps a command's own CliError and its exit code", async () => {
    const result = await invoke(["fail"], { commands: [failing(new CliError("missing_argument", "Pass --project."))] });
    expect(result).toEqual({
      code: 2,
      stdout: "",
      stderr: "projectflare: Pass --project.\nRun 'projectflare --help' for usage.\n",
    });
  });

  it.each([
    ["Bearer abc.def", "Bearer [redacted]"],
    ['{"password": "x1"}', '{"password": "[redacted]"}'],
    ["API_KEY=zzz other", "API_KEY=[redacted] other"],
    ["https://u:p@host/x?access_token=t", "https://[redacted]@host/x?access_token=[redacted]"],
  ])("redact(%j)", (input, output) => {
    expect(redact(input)).toBe(output);
  });
});

describe("cli: non-interactive mode", () => {
  it.each([
    [[], {}, true],
    [["--no-input"], {}, false],
    [["--json"], {}, false],
    [[], { stdin: false }, false],
    [[], { stdout: false }, false],
    [[], { env: { CI: "true" } }, false],
    [[], { env: { CI: "false" } }, true],
  ] as const)("%j with %j: interactive is %s", async (flags, terminal, interactive) => {
    seen.length = 0;
    await invoke(["task", "get", "1", ...flags], { terminal });
    expect(seen[0]?.interactive).toBe(interactive);
  });
});

describe("cli: cancellation", () => {
  it("exits 130 on Ctrl-C and hands the command the aborted signal", async () => {
    const controller = new AbortController();
    let signal: AbortSignal | undefined;
    const waiting: Command = {
      name: "wait",
      summary: "Waits",
      run: (context) => {
        signal = context.signal;
        setTimeout(() => controller.abort(), 0);
        return new Promise(() => {});
      },
    };
    const text = await invoke(["wait"], { commands: [waiting], signal: controller.signal });
    expect(text).toEqual({ code: 130, stdout: "", stderr: "projectflare: Cancelled.\n" });
    expect(signal?.aborted).toBe(true);
  });

  it("reports a command that fails because it was aborted as cancelled", async () => {
    const controller = new AbortController();
    const aborting: Command = {
      name: "wait",
      summary: "Waits",
      run: async () => {
        controller.abort();
        throw new DOMException("This operation was aborted", "AbortError");
      },
    };
    const result = await invoke(["wait", "--json"], { commands: [aborting], signal: controller.signal });
    expect(result.code).toBe(130);
    expect(envelope(result.stdout)).toEqual({ ok: false, error: { code: "cancelled", message: "Cancelled." } });
  });

  it("aborts the signal on SIGINT and stops listening when disposed", () => {
    const before = process.listenerCount("SIGINT");
    const interrupt = listenForInterrupt();
    expect(process.listenerCount("SIGINT")).toBe(before + 1);
    process.emit("SIGINT", "SIGINT");
    expect(interrupt.signal.aborted).toBe(true);
    interrupt.dispose();
    expect(process.listenerCount("SIGINT")).toBe(before);
  });
});
