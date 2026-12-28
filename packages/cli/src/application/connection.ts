import {
  credentialAccount,
  loadRepoConfig,
  loadUserConfig,
  type RepoConfig,
  type StoredProfile,
  type UserConfig,
} from "./config.ts";
import { CliError } from "./errors.ts";
import type { CliPorts, Connection, ConnectionRequest } from "./ports.ts";
import { parseOrigin, parseProfileName, parseProjectId, parseToken } from "./values.ts";

/**
 * Which profile, instance, project and token a command uses (docs/cli.md#precedence):
 *
 * - profile: `--profile` > PROJECTFLARE_PROFILE > `profile` of `.projectflare.json` > the user's default profile;
 * - origin: PROJECTFLARE_URL > the profile's origin (never the repository file);
 * - project: `--project` > `projectId` of `.projectflare.json` when it names the same profile > the profile's project;
 * - token: PROJECTFLARE_TOKEN > the profile's stored token, which is used only for the origin it was saved for.
 *
 * A project id of the repository file or of a profile is dropped when PROJECTFLARE_URL points to another instance, so
 * one instance's project is never asked of another.
 */

export type ProfileSource = "flag" | "env" | "repo" | "default";
type OriginSource = "env" | "profile";
type ProjectSource = "flag" | "repo" | "profile";

export interface Selection {
  user: UserConfig;
  repo: RepoConfig | undefined;
  profile: { name: string; source: ProfileSource } | undefined;
  /** The selected profile as stored; undefined when it does not exist (or none is selected). */
  stored: StoredProfile | undefined;
  origin: { value: string; source: OriginSource } | undefined;
  projectId: { value: string; source: ProjectSource } | undefined;
  /** PROJECTFLARE_TOKEN, when set. */
  envToken: string | undefined;
}

const sourceLabels: Record<ProfileSource, string> = {
  flag: "--profile",
  env: "PROJECTFLARE_PROFILE",
  repo: ".projectflare.json",
  default: "the default profile",
};

export function describeProfileSource(source: ProfileSource): string {
  return sourceLabels[source];
}

function envValue(env: Readonly<Record<string, string | undefined>>, name: string): string | undefined {
  const value = env[name]?.trim();
  return value ? value : undefined;
}

export function selectProfileName(
  flag: string | undefined,
  env: Readonly<Record<string, string | undefined>>,
  repo: RepoConfig | undefined,
  user: UserConfig,
): { name: string; source: ProfileSource } | undefined {
  if (flag !== undefined) return { name: parseProfileName(flag, "invalid_argument", "--profile"), source: "flag" };
  const fromEnv = envValue(env, "PROJECTFLARE_PROFILE");
  if (fromEnv) return { name: parseProfileName(fromEnv, "invalid_config", "PROJECTFLARE_PROFILE"), source: "env" };
  if (repo?.profile) return { name: repo.profile, source: "repo" };
  if (user.defaultProfile) return { name: user.defaultProfile, source: "default" };
  return undefined;
}

export async function select(
  ports: CliPorts,
  request: { profile?: string | undefined; project?: string | undefined },
): Promise<Selection> {
  const env = ports.runtime.env;
  const user = await loadUserConfig(ports.config);
  const repo = await loadRepoConfig(ports.config);
  const profile = selectProfileName(request.profile, env, repo, user);
  const stored = profile ? user.profiles[profile.name] : undefined;

  const envUrl = envValue(env, "PROJECTFLARE_URL");
  const origin = envUrl
    ? {
        value: parseOrigin(envUrl, {
          allowInsecureLocalhost: env.PROJECTFLARE_ALLOW_INSECURE_LOCALHOST === "1",
          code: "invalid_config",
          source: "PROJECTFLARE_URL",
        }),
        source: "env" as const,
      }
    : stored
      ? { value: stored.origin, source: "profile" as const }
      : undefined;

  // A project id belongs to the instance of its profile: kept only while the origin is that profile's.
  const sameInstance = stored === undefined || origin?.value === stored.origin;
  let projectId: Selection["projectId"];
  if (request.project !== undefined) {
    projectId = { value: parseProjectId(request.project, "invalid_argument", "--project"), source: "flag" };
  } else if (repo?.projectId && profile && repo.profile === profile.name && sameInstance) {
    projectId = { value: repo.projectId, source: "repo" };
  } else if (stored?.projectId && sameInstance) {
    projectId = { value: stored.projectId, source: "profile" };
  }

  const envTokenText = envValue(env, "PROJECTFLARE_TOKEN");
  let envToken: string | undefined;
  if (envTokenText) {
    try {
      envToken = parseToken(envTokenText, "PROJECTFLARE_TOKEN");
    } catch (error) {
      throw new CliError("invalid_config", (error as Error).message);
    }
  }
  return { user, repo, profile, stored, origin, projectId, envToken };
}

function noProfile(selection: Selection): CliError {
  if (selection.profile) {
    const { name, source } = selection.profile;
    return new CliError(
      "profile_not_found",
      `Profile '${name}' (from ${describeProfileSource(source)}) does not exist. ` +
        `Run 'projectflare login --profile ${name} --url <origin>', or set PROJECTFLARE_URL and PROJECTFLARE_TOKEN.`,
    );
  }
  return new CliError(
    "profile_not_found",
    "No profile is selected. Run 'projectflare login --url <origin>', or set PROJECTFLARE_URL and PROJECTFLARE_TOKEN.",
  );
}

/**
 * The stored token of the selected profile for the selected origin, or the reason there is none. Reading it never
 * contacts the server.
 */
export async function storedToken(
  ports: CliPorts,
  selection: Selection,
  signal: AbortSignal,
): Promise<{ token: string } | { error: CliError }> {
  const { profile, stored, origin } = selection;
  if (!origin) return { error: noProfile(selection) };
  if (!profile || !stored) {
    return {
      error: new CliError(
        "not_logged_in",
        `No token for ${origin.value}: set PROJECTFLARE_TOKEN, or run 'projectflare login --url ${origin.value}'.`,
      ),
    };
  }
  const credential = stored.credential;
  const login = `Run 'projectflare login --profile ${profile.name}'`;
  if (!credential) {
    return { error: new CliError("not_logged_in", `Profile '${profile.name}' has no stored token. ${login}.`) };
  }
  if (credential.origin !== origin.value) {
    const where = origin.source === "env" ? "PROJECTFLARE_URL" : "the profile";
    return {
      error: new CliError(
        "credential_origin_mismatch",
        `The stored token of profile '${profile.name}' was saved for ${credential.origin}, but ${where} points to ` +
          `${origin.value}; it is not sent there. ${login} for that origin, or set PROJECTFLARE_TOKEN.`,
      ),
    };
  }
  const token = await ports.secrets
    .of(credential.storage)
    .get(credentialAccount(profile.name, credential.origin), signal);
  if (token === undefined) {
    return {
      error: new CliError("not_logged_in", `The token of profile '${profile.name}' is no longer stored. ${login}.`),
    };
  }
  return { token };
}

/** The connection for #221's HTTP client (`Connection` in ports.ts). */
export async function resolveConnection(ports: CliPorts, request: ConnectionRequest): Promise<Connection> {
  const selection = await select(ports, request);
  if (!selection.origin) throw noProfile(selection);
  const profile = selection.profile?.name;
  const projectId = selection.projectId?.value;
  if (selection.envToken) return { profile, origin: selection.origin.value, token: selection.envToken, projectId };
  const result = await storedToken(ports, selection, request.signal);
  if ("error" in result) throw result.error;
  return { profile, origin: selection.origin.value, token: result.token, projectId };
}
