import { readdirSync, readFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { expect } from "vitest";
import type { CliPorts, SecretStore } from "../../packages/cli/src/application/ports.ts";
import type { Envelope } from "../../packages/cli/src/presentation/output.ts";
import { run, type RunOptions } from "../../packages/cli/src/presentation/run.ts";

// What the CLI's tests share: the ports `run` is given, with what it printed, and the check that no token leaked.

/** An OS credential store kept in `entries`, so a test can see what was stored. */
export function fakeKeychain(entries: Map<string, string>): SecretStore {
  return {
    kind: "keychain",
    get: async (account) => entries.get(account),
    set: async (account, secret) => void entries.set(account, secret),
    delete: async (account) => entries.delete(account),
  };
}

/** Configuration that is never there and is not kept, for tests that need none. */
function noConfigFiles(dir: string): CliPorts["config"] {
  return {
    userConfigPath: join(dir, "config.json"),
    readUserConfig: async () => undefined,
    writeUserConfig: async () => {},
    readRepoConfig: async () => undefined,
    writeRepoConfig: async () => join(dir, ".projectflare.json"),
  };
}

const noSecrets: CliPorts["secrets"] = {
  system: async () => undefined,
  of: () => {
    throw new Error("no credential store in this test");
  },
};

export interface CliPortsOptions {
  /** Whether stdin and stdout are terminals (default: neither). */
  terminal?: { stdin: boolean; stdout: boolean };
  env?: Record<string, string>;
  stdin?: string;
  prompt?: CliPorts["input"]["prompt"];
  runtime?: Partial<CliPorts["runtime"]>;
  /** The configuration files (default: none, under `configDir`). */
  config?: CliPorts["config"];
  configDir?: string;
  /** The credential stores (default: none). */
  secrets?: CliPorts["secrets"];
  activity?: CliPorts["activity"];
}

/** The ports of one run, and what it wrote to stdout and stderr. */
export function cliPorts(options: CliPortsOptions = {}) {
  const out: string[] = [];
  const err: string[] = [];
  const ports: CliPorts = {
    io: {
      stdout: (text) => out.push(text),
      stderr: (text) => err.push(text),
      stdinIsTTY: options.terminal?.stdin ?? false,
      stdoutIsTTY: options.terminal?.stdout ?? false,
    },
    runtime: {
      cliVersion: "1.0.0",
      nodeVersion: "v26.14.0",
      platform: "linux",
      arch: "x64",
      env: options.env ?? {},
      ...options.runtime,
    },
    input: { readStdin: async () => options.stdin ?? "", prompt: options.prompt ?? (async () => "") },
    config: options.config ?? noConfigFiles(options.configDir ?? "/nonexistent"),
    secrets: options.secrets ?? noSecrets,
    ...(options.activity ? { activity: options.activity } : {}),
  };
  return { ports, out, err };
}

/** Runs the CLI with these ports. */
export async function runCli(
  argv: string[],
  io: ReturnType<typeof cliPorts>,
  options: Partial<Omit<RunOptions, "ports">> = {},
) {
  const code = await run(argv, { signal: new AbortController().signal, ...options, ports: io.ports });
  return { code, stdout: io.out.join(""), stderr: io.err.join("") };
}

/** The envelope of a run with `--json`, which prints nothing else. */
export function envelopeOf(result: { code: number; stdout: string; stderr: string }) {
  expect(result.stderr).toBe("");
  return { code: result.code, envelope: JSON.parse(result.stdout) as Envelope & { data?: any; error?: any } };
}

function filesUnder(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    return entry.isDirectory() ? filesUnder(path) : [path];
  });
}

/**
 * For `afterEach`: removes the test's directory, and fails when a token was printed or is in one of its files
 * (but those `allowed`, such as the token file of `--insecure-storage file`).
 */
export function removeAndExpectNoToken(check: {
  root: string;
  tokens: readonly string[];
  printed: readonly string[];
  allowed?: (path: string) => boolean;
}) {
  const has = (text: string) => check.tokens.some((token) => text.includes(token));
  const leaks = [
    ...filesUnder(check.root)
      .filter((path) => !check.allowed?.(path))
      .filter((path) => has(readFileSync(path, "utf8"))),
    ...check.printed.filter(has).map(() => "the output"),
  ];
  rmSync(check.root, { recursive: true, force: true });
  // Named without the token, so the failure itself does not print it.
  if (leaks.length) throw new Error(`A token was found in ${leaks.join(", ")}.`);
}
