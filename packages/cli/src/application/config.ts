import { CliError } from "./errors.ts";
import type { ConfigFiles, StorageKind } from "./ports.ts";
import { parseOrigin, parseProfileName, parseProjectId } from "./values.ts";

/**
 * The CLI's two configuration files (docs/cli.md#profiles), read strictly: an unknown key, a wrong type or broken JSON
 * is a configuration error (exit code 3) naming the file, never silently ignored.
 *
 * - The user's `config.json` holds the profiles: an origin, an optional project, and where the credential is kept.
 *   Never the token itself (that is in the credential store).
 * - The repository's `.projectflare.json` holds a profile name and a project id only. It is meant to be committed, so
 *   it can never name an origin or a token: a repository cannot send someone's token anywhere.
 */

interface CredentialRef {
  storage: StorageKind;
  /** The origin the token was saved for; the token is used for this origin only. */
  origin: string;
}

export interface StoredProfile {
  origin: string;
  projectId?: string;
  credential?: CredentialRef;
}

export interface UserConfig {
  defaultProfile?: string;
  profiles: Record<string, StoredProfile>;
}

export interface RepoConfig {
  path: string;
  profile?: string;
  projectId?: string;
}

const storageKinds: readonly StorageKind[] = ["keychain", "libsecret", "file"];

export function invalid(path: string, reason: string): CliError {
  return new CliError("invalid_config", `${path}: ${reason}`);
}

export function parseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return Symbol.for("invalid");
  }
}

export function objectOf(path: string, value: unknown, where: string): Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw invalid(path, `${where} must be a JSON object.`);
  }
  return value as Record<string, unknown>;
}

export function onlyKeys(
  path: string,
  value: Record<string, unknown>,
  allowed: readonly string[],
  where: string,
): void {
  const unknown = Object.keys(value).find((key) => !allowed.includes(key));
  if (unknown !== undefined) throw invalid(path, `unknown key '${unknown.slice(0, 40)}' in ${where}.`);
}

export function stringOf(path: string, value: unknown, where: string): string {
  if (typeof value !== "string") throw invalid(path, `${where} must be a string.`);
  return value;
}

function parseProfile(path: string, name: string, value: unknown): StoredProfile {
  const where = `profile '${name}'`;
  const profile = objectOf(path, value, where);
  onlyKeys(path, profile, ["origin", "projectId", "credential"], where);
  // A profile's http:// origin is accepted only for loopback addresses; login stored it with --allow-insecure-localhost.
  const origin = parseOrigin(stringOf(path, profile.origin, `${where}.origin`), {
    allowInsecureLocalhost: true,
    code: "invalid_config",
    source: `${path}: ${where}.origin`,
  });
  const result: StoredProfile = { origin };
  if (profile.projectId !== undefined) {
    result.projectId = parseProjectId(
      stringOf(path, profile.projectId, `${where}.projectId`),
      "invalid_config",
      `${path}: ${where}.projectId`,
    );
  }
  if (profile.credential !== undefined) {
    const credential = objectOf(path, profile.credential, `${where}.credential`);
    onlyKeys(path, credential, ["storage", "origin"], `${where}.credential`);
    const storage = stringOf(path, credential.storage, `${where}.credential.storage`);
    if (!storageKinds.includes(storage as StorageKind)) {
      throw invalid(path, `${where}.credential.storage must be one of ${storageKinds.join(", ")}.`);
    }
    result.credential = {
      storage: storage as StorageKind,
      origin: parseOrigin(stringOf(path, credential.origin, `${where}.credential.origin`), {
        allowInsecureLocalhost: true,
        code: "invalid_config",
        source: `${path}: ${where}.credential.origin`,
      }),
    };
  }
  return result;
}

function parseUserConfig(path: string, text: string | undefined): UserConfig {
  if (text === undefined) return { profiles: {} };
  const parsed = parseJson(text);
  if (typeof parsed === "symbol") throw invalid(path, "not valid JSON. Fix the file or remove it and log in again.");
  const root = objectOf(path, parsed, "the file");
  onlyKeys(path, root, ["version", "defaultProfile", "profiles"], "the file");
  if (root.version !== 1) throw invalid(path, "unsupported version (expected 1).");
  const profiles = objectOf(path, root.profiles ?? {}, "profiles");
  const config: UserConfig = { profiles: {} };
  for (const [name, value] of Object.entries(profiles)) {
    parseProfileName(name, "invalid_config", `${path}: profile '${name.slice(0, 40)}'`);
    config.profiles[name] = parseProfile(path, name, value);
  }
  if (root.defaultProfile !== undefined) {
    const name = stringOf(path, root.defaultProfile, "defaultProfile");
    if (!(name in config.profiles)) throw invalid(path, `defaultProfile '${name.slice(0, 40)}' is not a profile.`);
    config.defaultProfile = name;
  }
  return config;
}

export function serializeUserConfig(config: UserConfig): string {
  const profiles = Object.fromEntries(Object.entries(config.profiles).sort(([a], [b]) => a.localeCompare(b)));
  return `${JSON.stringify({ version: 1, defaultProfile: config.defaultProfile, profiles }, null, 2)}\n`;
}

/** Keys a repository file may not have, with the reason given to the person who wrote them. */
const forbiddenRepoKeys: Record<string, string> = {
  origin: "the instance's address comes from your user profile (projectflare login), never from a repository",
  url: "the instance's address comes from your user profile (projectflare login), never from a repository",
  token: "a token never belongs in a repository file; use projectflare login or PROJECTFLARE_TOKEN",
  credential: "a token never belongs in a repository file; use projectflare login or PROJECTFLARE_TOKEN",
};

function parseRepoConfig(path: string, text: string): RepoConfig {
  const parsed = parseJson(text);
  if (typeof parsed === "symbol") throw invalid(path, "not valid JSON.");
  const root = objectOf(path, parsed, "the file");
  for (const key of Object.keys(root)) {
    const reason = forbiddenRepoKeys[key.toLowerCase()];
    if (reason) throw invalid(path, `'${key}' is not allowed: ${reason}.`);
  }
  onlyKeys(path, root, ["profile", "projectId"], "the file");
  const config: RepoConfig = { path };
  if (root.profile !== undefined) {
    config.profile = parseProfileName(stringOf(path, root.profile, "profile"), "invalid_config", `${path}: profile`);
  }
  if (root.projectId !== undefined) {
    if (config.profile === undefined) {
      throw invalid(path, "projectId needs a profile: a project id belongs to one instance.");
    }
    config.projectId = parseProjectId(
      stringOf(path, root.projectId, "projectId"),
      "invalid_config",
      `${path}: projectId`,
    );
  }
  return config;
}

export function serializeRepoConfig(config: { profile: string; projectId?: string }): string {
  return `${JSON.stringify({ profile: config.profile, projectId: config.projectId }, null, 2)}\n`;
}

export async function loadUserConfig(files: ConfigFiles): Promise<UserConfig> {
  return parseUserConfig(files.userConfigPath, await files.readUserConfig());
}

export async function loadRepoConfig(files: ConfigFiles): Promise<RepoConfig | undefined> {
  const found = await files.readRepoConfig();
  return found ? parseRepoConfig(found.path, found.text) : undefined;
}

/** The credential store's name for a profile's token: the profile and the origin it is bound to. */
export function credentialAccount(profile: string, origin: string): string {
  return `${profile}@${origin}`;
}
