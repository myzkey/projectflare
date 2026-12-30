import {
  credentialAccount,
  loadRepoConfig,
  loadUserConfig,
  serializeRepoConfig,
  serializeUserConfig,
  type StoredProfile,
} from "./config.ts";
import { describeProfileSource, select, selectProfileName, storedToken } from "./connection.ts";
import { CliError, exitCodes } from "./errors.ts";
import type { CliPorts, Connection, StorageKind } from "./ports.ts";
import type { Identity } from "./server-data.ts";
import { parseOrigin, parseProfileName, parseProjectId, parseToken } from "./values.ts";

/** The use cases of `login`, `logout`, `init`, `status` and `profile list/use` (docs/cli.md#profiles). */

export const storageLabels: Record<StorageKind, string> = {
  keychain: "the macOS Keychain",
  libsecret: "the Secret Service (libsecret)",
  file: "a file readable only by you",
};

export const revokeHint =
  "The token itself stays valid on the server until you revoke it in ProjectFlare under Account → API tokens.";

export interface LoginInput {
  profile?: string;
  url?: string;
  project?: string;
  tokenStdin: boolean;
  insecureStorage?: string;
  allowInsecureLocalhost: boolean;
  interactive: boolean;
  signal: AbortSignal;
  /**
   * Asks the server who the token is (`GET /api/cli/me`) before it is stored; undefined with `--no-verify`. A refusal
   * (exit 4) stores nothing; a server or network failure stores the token with a warning.
   */
  verify?: (connection: Connection) => Promise<Identity>;
}

export interface LoginResult {
  profile: string;
  origin: string;
  projectId: string | null;
  storage: StorageKind;
  default: boolean;
  /** The origin the profile pointed to before, when login changed it (its old token was removed). */
  previousOrigin: string | null;
  /** `verified`: the server accepted the token; `skipped`: `--no-verify`; `unverified`: the server could not say. */
  verification: "verified" | "skipped" | "unverified";
  /** Who the token acts as, when verified. */
  identity: Identity | null;
  /** Why the token could not be checked (`unverified`), redacted like every message. */
  warning: string | null;
}

export async function chooseStore(ports: CliPorts, insecureStorage: string | undefined, signal: AbortSignal) {
  if (insecureStorage !== undefined) {
    if (insecureStorage !== "file") {
      throw new CliError("invalid_argument", "--insecure-storage accepts only 'file'.");
    }
    return ports.secrets.of("file");
  }
  const store = await ports.secrets.system(signal);
  if (!store) {
    throw new CliError(
      "credential_storage_unavailable",
      "No credential store was found (the macOS Keychain, or secret-tool of libsecret on Linux). Set " +
        "PROJECTFLARE_TOKEN instead of logging in, or keep the token in a file readable only by you with " +
        "--insecure-storage file (docs/cli.md#credential-storage).",
    );
  }
  return store;
}

/**
 * Asks the server about the token before anything is stored. A token the server refuses (401, 403: exit 4) is not
 * stored, and the profile and any token it had stay as they were. When the server cannot answer (the network, a 5xx,
 * a redirect or an answer that is not ProjectFlare's, a 404 of an older server) the token is stored anyway, with a
 * warning: the server is the judge of a token, and it was not reached.
 */
async function verifyToken(
  verify: LoginInput["verify"],
  connection: Connection,
): Promise<Pick<LoginResult, "verification" | "identity" | "warning">> {
  if (!verify) return { verification: "skipped", identity: null, warning: null };
  try {
    return { verification: "verified", identity: await verify(connection), warning: null };
  } catch (error) {
    if (!(error instanceof CliError)) throw error;
    if (error.exitCode === exitCodes.auth) {
      throw new CliError(
        error.code,
        `${error.message} Nothing was saved. Check the token and the instance, or create a token under Account → ` +
          "API tokens.",
        error.details,
      );
    }
    if (error.exitCode !== exitCodes.server && error.exitCode !== exitCodes.rejected) throw error;
    return {
      verification: "unverified",
      identity: null,
      warning: `The token was saved but not checked: ${error.message}`,
    };
  }
}

/**
 * Saves a token for one origin under a profile. The token comes from stdin (`--token-stdin`) or a hidden prompt, never
 * from the command line, and is checked with the server first unless `verify` is undefined (`--no-verify`).
 */
export async function login(ports: CliPorts, input: LoginInput): Promise<LoginResult> {
  const { signal } = input;
  const user = await loadUserConfig(ports.config);
  const repo = await loadRepoConfig(ports.config);
  const name = selectProfileName(input.profile, ports.runtime.env, repo, user)?.name ?? "default";
  const existing: StoredProfile | undefined = user.profiles[name];

  const originOptions = { allowInsecureLocalhost: input.allowInsecureLocalhost, code: "invalid_argument" as const };
  let origin: string;
  if (input.url !== undefined) origin = parseOrigin(input.url, { ...originOptions, source: "--url" });
  else if (existing) origin = existing.origin;
  else if (input.interactive) {
    const typed = await ports.input.prompt("ProjectFlare URL (https://...): ", { hidden: false, signal });
    origin = parseOrigin(typed, { ...originOptions, source: "URL" });
  } else {
    throw new CliError("missing_argument", "Pass the instance's address with --url <origin>.");
  }

  const projectId =
    input.project !== undefined
      ? parseProjectId(input.project, "invalid_argument", "--project")
      : existing?.origin === origin
        ? existing.projectId
        : undefined;

  const store = await chooseStore(ports, input.insecureStorage, signal);

  let tokenText: string;
  if (input.tokenStdin) tokenText = await ports.input.readStdin(signal);
  else if (input.interactive) {
    tokenText = await ports.input.prompt("API token (Account → API tokens, input hidden): ", { hidden: true, signal });
  } else {
    throw new CliError(
      "missing_argument",
      "Give the token on stdin with --token-stdin (projectflare login --token-stdin < token.txt), or set " +
        "PROJECTFLARE_TOKEN instead of logging in. A token is never accepted as an argument.",
    );
  }
  const token = parseToken(tokenText, input.tokenStdin ? "stdin" : "token");
  const checked = await verifyToken(input.verify, { origin, token, profile: name, projectId });

  const account = credentialAccount(name, origin);
  await store.set(account, token, signal);
  const previous = existing?.credential;
  if (previous && (previous.storage !== store.kind || previous.origin !== origin)) {
    await ports.secrets.of(previous.storage).delete(credentialAccount(name, previous.origin), signal);
  }

  const profile: StoredProfile = { origin, credential: { storage: store.kind, origin } };
  if (projectId) profile.projectId = projectId;
  user.profiles[name] = profile;
  user.defaultProfile ??= name;
  await ports.config.writeUserConfig(serializeUserConfig(user));
  return {
    profile: name,
    origin,
    projectId: projectId ?? null,
    storage: store.kind,
    default: user.defaultProfile === name,
    previousOrigin: existing && existing.origin !== origin ? existing.origin : null,
    ...checked,
  };
}

export interface LogoutResult {
  profile: string;
  origin: string;
  removed: boolean;
  storage: StorageKind | null;
  /** PROJECTFLARE_TOKEN is set: logout does not touch it. */
  envToken: boolean;
}

/** Deletes the profile's stored token. The profile (origin, project) stays; the token is revoked in the web UI. */
export async function logout(ports: CliPorts, input: { profile?: string; signal: AbortSignal }): Promise<LogoutResult> {
  const user = await loadUserConfig(ports.config);
  const repo = await loadRepoConfig(ports.config);
  const selected = selectProfileName(input.profile, ports.runtime.env, repo, user);
  if (!selected) throw new CliError("profile_not_found", "No profile is selected; pass --profile <name>.");
  const stored = user.profiles[selected.name];
  if (!stored) {
    throw new CliError(
      "profile_not_found",
      `Profile '${selected.name}' (from ${describeProfileSource(selected.source)}) does not exist.`,
    );
  }
  const envToken = Boolean(ports.runtime.env.PROJECTFLARE_TOKEN?.trim());
  const credential = stored.credential;
  if (!credential) return { profile: selected.name, origin: stored.origin, removed: false, storage: null, envToken };
  const removed = await ports.secrets
    .of(credential.storage)
    .delete(credentialAccount(selected.name, credential.origin), input.signal);
  delete stored.credential;
  await ports.config.writeUserConfig(serializeUserConfig(user));
  return { profile: selected.name, origin: stored.origin, removed, storage: credential.storage, envToken };
}

export interface InitResult {
  path: string;
  profile: string;
  projectId: string;
  /** Whether the profile exists in this user's configuration. */
  profileExists: boolean;
}

/** Writes the repository's `.projectflare.json`: a profile name and a project id, nothing secret, no origin. */
export async function init(
  ports: CliPorts,
  input: { profile?: string; project?: string; force: boolean; interactive: boolean; signal: AbortSignal },
): Promise<InitResult> {
  const user = await loadUserConfig(ports.config);
  let name: string | undefined;
  if (input.profile !== undefined) name = parseProfileName(input.profile, "invalid_argument", "--profile");
  else {
    const fromEnv = ports.runtime.env.PROJECTFLARE_PROFILE?.trim();
    name = fromEnv ? parseProfileName(fromEnv, "invalid_config", "PROJECTFLARE_PROFILE") : user.defaultProfile;
  }
  if (!name) throw new CliError("missing_argument", "Pass the profile with --profile <name>.");
  const stored = user.profiles[name];

  let projectId: string;
  if (input.project !== undefined) projectId = parseProjectId(input.project, "invalid_argument", "--project");
  else if (stored?.projectId) projectId = stored.projectId;
  else if (input.interactive) {
    const typed = await ports.input.prompt("Project id: ", { hidden: false, signal: input.signal });
    projectId = parseProjectId(typed.trim(), "invalid_argument", "Project id");
  } else throw new CliError("missing_argument", "Pass the project with --project <id>.");

  const path = await ports.config.writeRepoConfig(serializeRepoConfig({ profile: name, projectId }), {
    overwrite: input.force,
  });
  return { path, profile: name, projectId, profileExists: stored !== undefined };
}

export interface StatusResult {
  profile: { name: string; source: string; exists: boolean } | null;
  origin: { value: string; source: string } | null;
  projectId: { value: string; source: string } | null;
  credential: {
    /** `env`: PROJECTFLARE_TOKEN; `store`: the profile's stored token; null: none usable. */
    source: "env" | "store" | null;
    storage: StorageKind | null;
    /** Whether a token would be sent. Never the token itself. */
    present: boolean;
    /** Why there is none, when there is none. */
    problem: string | null;
  };
  userConfig: string;
  repoConfig: string | null;
}

/** What a command would use, without the token and without contacting the server. */
export async function status(
  ports: CliPorts,
  input: { profile?: string; project?: string; signal: AbortSignal },
): Promise<StatusResult> {
  const selection = await select(ports, input);
  const { profile, stored, origin, projectId } = selection;
  let credential: StatusResult["credential"];
  if (selection.envToken) {
    credential = { source: "env", storage: null, present: true, problem: null };
  } else {
    const result = await storedToken(ports, selection, input.signal);
    credential =
      "token" in result
        ? { source: "store", storage: stored?.credential?.storage ?? null, present: true, problem: null }
        : {
            source: null,
            storage: stored?.credential?.storage ?? null,
            present: false,
            problem: result.error.message,
          };
  }
  return {
    profile: profile
      ? { name: profile.name, source: describeProfileSource(profile.source), exists: stored !== undefined }
      : null,
    origin: origin ? { value: origin.value, source: origin.source === "env" ? "PROJECTFLARE_URL" : "profile" } : null,
    projectId: projectId
      ? {
          value: projectId.value,
          source: { flag: "--project", repo: ".projectflare.json", profile: "profile" }[projectId.source],
        }
      : null,
    credential,
    userConfig: ports.config.userConfigPath,
    repoConfig: selection.repo?.path ?? null,
  };
}

export interface ProfileSummary {
  name: string;
  origin: string;
  projectId: string | null;
  storage: StorageKind | null;
  default: boolean;
}

/** The profiles of this user, from the configuration only: credential stores are not opened. */
export async function listProfiles(ports: CliPorts): Promise<ProfileSummary[]> {
  const user = await loadUserConfig(ports.config);
  return Object.entries(user.profiles).map(([name, profile]) => ({
    name,
    origin: profile.origin,
    projectId: profile.projectId ?? null,
    storage: profile.credential?.storage ?? null,
    default: user.defaultProfile === name,
  }));
}

/** Makes a profile the default one. */
export async function setDefaultProfile(ports: CliPorts, input: { name: string }): Promise<ProfileSummary> {
  const name = parseProfileName(input.name, "invalid_argument", "profile");
  const user = await loadUserConfig(ports.config);
  const profile = user.profiles[name];
  if (!profile) throw new CliError("profile_not_found", `Profile '${name}' does not exist.`);
  user.defaultProfile = name;
  await ports.config.writeUserConfig(serializeUserConfig(user));
  return {
    name,
    origin: profile.origin,
    projectId: profile.projectId ?? null,
    storage: profile.credential?.storage ?? null,
    default: true,
  };
}
