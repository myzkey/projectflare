import { randomBytes } from "node:crypto";
import { access, mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { dirname, isAbsolute, join } from "node:path";
import { CliError } from "../application/errors.ts";
import type { ConfigFiles } from "../application/ports.ts";

/**
 * The user configuration directory: `%APPDATA%\projectflare` on Windows, otherwise `$XDG_CONFIG_HOME/projectflare`
 * (when set to an absolute path) or `~/.config/projectflare`, on macOS too.
 */
export function userConfigDir(env: Readonly<Record<string, string | undefined>>, platform: string, home: string) {
  if (platform === "win32") return join(env.APPDATA || join(home, "AppData", "Roaming"), "projectflare");
  const xdg = env.XDG_CONFIG_HOME;
  return join(xdg && isAbsolute(xdg) ? xdg : join(home, ".config"), "projectflare");
}

function isMissing(error: unknown): boolean {
  return (error as NodeJS.ErrnoException).code === "ENOENT";
}

async function readIfExists(path: string): Promise<string | undefined> {
  try {
    return await readFile(path, "utf8");
  } catch (error) {
    if (isMissing(error)) return undefined;
    throw new CliError("invalid_config", `${path}: cannot be read (${(error as NodeJS.ErrnoException).code}).`);
  }
}

/**
 * Writes a file readable by its owner only (0600, in a 0700 directory), atomically: a new file next to it, then a
 * rename, so a crash never leaves half a file. On Windows the modes do nothing; the user's profile directory is
 * already private to the user.
 */
export async function writePrivateFile(path: string, text: string): Promise<void> {
  await mkdir(dirname(path), { recursive: true, mode: 0o700 });
  const temporary = `${path}.${randomBytes(6).toString("hex")}.tmp`;
  try {
    await writeFile(temporary, text, { mode: 0o600, flag: "wx" });
    await rename(temporary, path);
  } catch (error) {
    await rm(temporary, { force: true });
    throw new CliError("invalid_config", `${path}: cannot be written (${(error as NodeJS.ErrnoException).code}).`);
  }
}

const repoConfigName = ".projectflare.json";

export function nodeConfigFiles(options: { configDir: string; cwd: string }): ConfigFiles {
  const userConfigPath = join(options.configDir, "config.json");
  return {
    userConfigPath,
    readUserConfig: () => readIfExists(userConfigPath),
    writeUserConfig: (text) => writePrivateFile(userConfigPath, text),
    async readRepoConfig() {
      // From the working directory up; the repository's root (the directory with .git) is the last one looked at.
      for (let dir = options.cwd; ; dir = dirname(dir)) {
        const path = join(dir, repoConfigName);
        const text = await readIfExists(path);
        if (text !== undefined) return { path, text };
        const atRoot = await access(join(dir, ".git")).then(
          () => true,
          () => false,
        );
        if (atRoot || dirname(dir) === dir) return undefined;
      }
    },
    async writeRepoConfig(text, { overwrite }) {
      const path = join(options.cwd, repoConfigName);
      try {
        await writeFile(path, text, { flag: overwrite ? "w" : "wx" });
      } catch (error) {
        const code = (error as NodeJS.ErrnoException).code;
        if (code === "EEXIST") throw new CliError("invalid_config", `${path} exists; pass --force to replace it.`);
        throw new CliError("invalid_config", `${path}: cannot be written (${code}).`);
      }
      return path;
    },
  };
}
