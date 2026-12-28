import { spawn } from "node:child_process";
import { constants } from "node:fs";
import { access, readFile, stat } from "node:fs/promises";
import { delimiter, join } from "node:path";
import { CliError } from "../application/errors.ts";
import type { SecretStore, SecretStores, StorageKind } from "../application/ports.ts";
import { writePrivateFile } from "./node-config.ts";

/**
 * The credential stores (docs/cli.md#credential-storage), through the operating system's own tools so the CLI needs
 * no dependency: `security` for the macOS Keychain, `secret-tool` for the Secret Service (libsecret) on Linux. The
 * secret is always handed over on the tool's stdin, never in its arguments, which other users can read in the process
 * list. The file store is used only when asked for (`--insecure-storage file`).
 */

const service = "projectflare";

interface ToolResult {
  code: number | null;
  stdout: string;
  stderr: string;
}

/** Runs a program; undefined when it is not installed. */
export type RunTool = (
  command: string,
  args: readonly string[],
  options: { stdin?: string; signal: AbortSignal },
) => Promise<ToolResult | undefined>;

const nodeRunTool: RunTool = (command, args, { stdin, signal }) =>
  new Promise((resolve, reject) => {
    const child = spawn(command, args, { stdio: ["pipe", "pipe", "pipe"], signal });
    let stdout = "";
    let stderr = "";
    child.stdout.setEncoding("utf8").on("data", (chunk: string) => (stdout += chunk));
    child.stderr.setEncoding("utf8").on("data", (chunk: string) => (stderr += chunk));
    child.on("error", (error: NodeJS.ErrnoException) => (error.code === "ENOENT" ? resolve(undefined) : reject(error)));
    child.on("close", (code) => resolve({ code, stdout, stderr }));
    child.stdin.on("error", () => {});
    child.stdin.end(stdin ?? "");
  });

function storeFailure(kind: string, action: string, result: ToolResult | undefined): CliError {
  const detail = result
    ? result.stderr.trim().split("\n")[0]?.slice(0, 200) || `exit code ${result.code}`
    : "not found";
  return new CliError("credential_storage_unavailable", `Could not ${action} the token in ${kind}: ${detail}`);
}

/** Without the newline the tools print after a secret. */
function chomp(text: string): string {
  return text.replace(/\r?\n$/, "");
}

/** A value inside double quotes of `security -i`'s command language. */
function quoted(value: string): string {
  return `"${value.replace(/[\\"]/g, (c) => `\\${c}`)}"`;
}

// `security` exits with 44 (errSecItemNotFound) when there is no such item.
const keychainNotFound = 44;

export function keychainStore(run: RunTool): SecretStore {
  const find = (account: string, signal: AbortSignal) =>
    run("security", ["find-generic-password", "-s", service, "-a", account, "-w"], { signal });
  return {
    kind: "keychain",
    async get(account, signal) {
      const result = await find(account, signal);
      if (result?.code === 0) return chomp(result.stdout);
      if (result?.code === keychainNotFound) return undefined;
      throw storeFailure("the macOS Keychain", "read", result);
    },
    async set(account, secret, signal) {
      // `security add-generic-password -w <secret>` would put the secret in the process list: the command is given
      // to `security -i` on stdin instead. -U replaces an existing item.
      const command = `add-generic-password -U -s ${quoted(service)} -a ${quoted(account)} -l ${quoted(`ProjectFlare CLI (${account})`)} -w ${quoted(secret)}\n`;
      const result = await run("security", ["-i"], { stdin: command, signal });
      // `security -i` exits 0 even when a command fails: read the item back to know it is there.
      const stored = await find(account, signal);
      if (result?.code !== 0 || stored?.code !== 0 || chomp(stored.stdout) !== secret) {
        // Not its stderr: what `security -i` reports may quote the command, which holds the secret.
        throw storeFailure("the macOS Keychain", "store", result && { ...result, stderr: "" });
      }
    },
    async delete(account, signal) {
      const result = await run("security", ["delete-generic-password", "-s", service, "-a", account], { signal });
      if (result?.code === 0) return true;
      if (result?.code === keychainNotFound) return false;
      throw storeFailure("the macOS Keychain", "delete", result);
    },
  };
}

export function libsecretStore(run: RunTool): SecretStore {
  const attributes = (account: string) => ["service", service, "account", account];
  const store: SecretStore = {
    kind: "libsecret",
    async get(account, signal) {
      const result = await run("secret-tool", ["lookup", ...attributes(account)], { signal });
      if (result?.code === 0 && result.stdout) return chomp(result.stdout);
      // Not found: exit code 1 with nothing printed.
      if (result?.code === 1 && !result.stderr.trim()) return undefined;
      if (result?.code === 0) return undefined;
      throw storeFailure("the Secret Service", "read", result);
    },
    async set(account, secret, signal) {
      const label = `ProjectFlare CLI (${account})`;
      const result = await run("secret-tool", ["store", "--label", label, ...attributes(account)], {
        stdin: secret,
        signal,
      });
      if (result?.code !== 0) throw storeFailure("the Secret Service", "store", result);
    },
    async delete(account, signal) {
      const existed = (await store.get(account, signal)) !== undefined;
      if (!existed) return false;
      const result = await run("secret-tool", ["clear", ...attributes(account)], { signal });
      if (result?.code !== 0) throw storeFailure("the Secret Service", "delete", result);
      return true;
    },
  };
  return store;
}

/**
 * Tokens in `credentials.json` of the configuration directory, 0600. Anyone who can read the file (a backup, a synced
 * home directory, another program running as the user) has the tokens, so it is used only when asked for. It is
 * refused when others can read it.
 */
export function fileSecretStore(path: string, platform: string): SecretStore {
  async function load(): Promise<Record<string, string>> {
    let text: string;
    try {
      text = await readFile(path, "utf8");
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") return {};
      throw new CliError("invalid_config", `${path}: cannot be read (${(error as NodeJS.ErrnoException).code}).`);
    }
    if (platform !== "win32" && ((await stat(path)).mode & 0o077) !== 0) {
      throw new CliError("invalid_config", `${path} can be read by other users; run 'chmod 600 ${path}' first.`);
    }
    let parsed: unknown;
    try {
      parsed = JSON.parse(text);
    } catch {
      parsed = undefined;
    }
    const credentials = (parsed as { version?: unknown; credentials?: unknown } | undefined)?.credentials;
    if (
      (parsed as { version?: unknown } | undefined)?.version !== 1 ||
      typeof credentials !== "object" ||
      credentials === null ||
      Object.values(credentials).some((value) => typeof value !== "string")
    ) {
      throw new CliError("invalid_config", `${path}: not a credentials file of the CLI. Remove it and log in again.`);
    }
    return { ...(credentials as Record<string, string>) };
  }
  const save = (credentials: Record<string, string>) =>
    writePrivateFile(path, `${JSON.stringify({ version: 1, credentials }, null, 2)}\n`);
  return {
    kind: "file",
    async get(account) {
      return (await load())[account];
    },
    async set(account, secret) {
      const credentials = await load();
      credentials[account] = secret;
      await save(credentials);
    },
    async delete(account) {
      const credentials = await load();
      if (!(account in credentials)) return false;
      delete credentials[account];
      await save(credentials);
      return true;
    },
  };
}

async function onPath(command: string, env: Readonly<Record<string, string | undefined>>): Promise<boolean> {
  for (const dir of (env.PATH ?? "").split(delimiter).filter(Boolean)) {
    const found = await access(join(dir, command), constants.X_OK).then(
      () => true,
      () => false,
    );
    if (found) return true;
  }
  return false;
}

export function nodeSecretStores(options: {
  platform: string;
  configDir: string;
  env: Readonly<Record<string, string | undefined>>;
  run?: RunTool;
}): SecretStores {
  const run = options.run ?? nodeRunTool;
  const stores: Record<StorageKind, SecretStore> = {
    keychain: keychainStore(run),
    libsecret: libsecretStore(run),
    file: fileSecretStore(join(options.configDir, "credentials.json"), options.platform),
  };
  return {
    async system() {
      if (options.platform === "darwin") return stores.keychain;
      if (options.platform === "linux" && (await onPath("secret-tool", options.env))) return stores.libsecret;
      return undefined;
    },
    of: (kind) => stores[kind],
  };
}
