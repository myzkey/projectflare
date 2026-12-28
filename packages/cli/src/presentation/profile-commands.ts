import {
  init,
  listProfiles,
  login,
  logout,
  revokeHint,
  status,
  storageLabels,
  setDefaultProfile,
} from "../application/profiles.ts";
import type { Command, CommandContext, OptionDefinition } from "./command.ts";

/** `--profile`, for every command that connects (docs/cli.md#precedence); exported once #222 adds such commands. */
const profileOption: OptionDefinition = {
  type: "string",
  valueName: "name",
  description: "The profile (default: PROJECTFLARE_PROFILE, .projectflare.json, then the default profile)",
};

/** `--project`, for every command that works in one project. */
const projectOption: OptionDefinition = {
  type: "string",
  valueName: "id",
  description: "The project id (default: .projectflare.json, then the profile's project)",
};

function stringOption(context: CommandContext, name: string): string | undefined {
  const value = context.options[name];
  return typeof value === "string" ? value : undefined;
}

const loginCommand: Command = {
  name: "login",
  summary: "Save an API token for an instance in a profile",
  options: {
    profile: {
      ...profileOption,
      description: "The profile to save it in (default: as for other commands, else 'default')",
    },
    url: {
      type: "string",
      valueName: "origin",
      description: "The instance, https://host[:port] (default: the profile's)",
    },
    project: { ...projectOption, description: "The project to select in the profile" },
    "token-stdin": { type: "boolean", description: "Read the token from stdin instead of a hidden prompt" },
    "insecure-storage": {
      type: "string",
      valueName: "file",
      description: "Keep the token in a 0600 file instead of the OS credential store (docs/cli.md)",
    },
    "allow-insecure-localhost": {
      type: "boolean",
      description: "Accept http:// for localhost, 127.0.0.1 and [::1] (local development)",
    },
  },
  async run(context) {
    const result = await login(context.ports, {
      profile: stringOption(context, "profile"),
      url: stringOption(context, "url"),
      project: stringOption(context, "project"),
      tokenStdin: context.options["token-stdin"] === true,
      insecureStorage: stringOption(context, "insecure-storage"),
      allowInsecureLocalhost: context.options["allow-insecure-localhost"] === true,
      interactive: context.interactive,
      signal: context.signal,
    });
    const lines = [
      `Saved the token for ${result.origin} in ${storageLabels[result.storage]}, profile '${result.profile}'${result.default ? " (default)" : ""}.`,
      ...(result.previousOrigin
        ? [`The profile pointed to ${result.previousOrigin} before; that token was removed.`]
        : []),
      ...(result.projectId ? [`Project: ${result.projectId}`] : []),
      "The token was not checked with the server.",
    ];
    return { data: result, text: lines.join("\n") };
  },
};

const logoutCommand: Command = {
  name: "logout",
  summary: "Delete a profile's stored token from this machine",
  options: { profile: profileOption },
  async run(context) {
    const result = await logout(context.ports, { profile: stringOption(context, "profile"), signal: context.signal });
    const lines = [
      result.removed && result.storage
        ? `Removed the token of profile '${result.profile}' (${result.origin}) from ${storageLabels[result.storage]}.`
        : `Profile '${result.profile}' had no stored token.`,
      revokeHint,
      ...(result.envToken ? ["PROJECTFLARE_TOKEN is still set in this environment; logout does not change it."] : []),
    ];
    return { data: result, text: lines.join("\n") };
  },
};

const initCommand: Command = {
  name: "init",
  summary: "Write .projectflare.json (profile and project, nothing secret) here",
  options: {
    profile: {
      ...profileOption,
      description: "The profile to name (default: PROJECTFLARE_PROFILE, the default profile)",
    },
    project: { ...projectOption, description: "The project id (default: the profile's project)" },
    force: { type: "boolean", description: "Replace an existing .projectflare.json" },
  },
  async run(context) {
    const result = await init(context.ports, {
      profile: stringOption(context, "profile"),
      project: stringOption(context, "project"),
      force: context.options.force === true,
      interactive: context.interactive,
      signal: context.signal,
    });
    const lines = [
      `Wrote ${result.path}: profile '${result.profile}', project ${result.projectId}.`,
      ...(result.profileExists
        ? []
        : [
            `There is no profile '${result.profile}' on this machine yet: run 'projectflare login --profile ${result.profile}'.`,
          ]),
    ];
    return { data: result, text: lines.join("\n") };
  },
};

const statusCommand: Command = {
  name: "status",
  summary: "Show the profile, instance, project and credential in use (never the token)",
  options: { profile: profileOption, project: projectOption },
  async run(context) {
    const result = await status(context.ports, {
      profile: stringOption(context, "profile"),
      project: stringOption(context, "project"),
      signal: context.signal,
    });
    const { profile, origin, projectId, credential } = result;
    const credentialText = credential.present
      ? credential.source === "env"
        ? "PROJECTFLARE_TOKEN"
        : `stored in ${credential.storage ? storageLabels[credential.storage] : "?"}`
      : `none (${credential.problem ?? "not logged in"})`;
    const rows: [string, string][] = [
      [
        "Profile",
        profile ? `${profile.name} (from ${profile.source}${profile.exists ? "" : ", not on this machine"})` : "none",
      ],
      ["Instance", origin ? `${origin.value} (from ${origin.source})` : "none"],
      ["Project", projectId ? `${projectId.value} (from ${projectId.source})` : "none"],
      ["Credential", credentialText],
      ["Config", result.userConfig],
      ["Repository", result.repoConfig ?? "no .projectflare.json"],
    ];
    return { data: result, text: rows.map(([key, value]) => `${`${key}:`.padEnd(12)}${value}`).join("\n") };
  },
};

const profileListCommand: Command = {
  name: "profile list",
  summary: "List the profiles of this machine",
  async run(context) {
    const profiles = await listProfiles(context.ports);
    const text = profiles.length
      ? profiles
          .map(
            (p) =>
              `${p.default ? "*" : " "} ${p.name}  ${p.origin}  project ${p.projectId ?? "-"}  ${p.storage ? `token in ${p.storage}` : "no token"}`,
          )
          .join("\n")
      : "No profiles. Run 'projectflare login --url <origin>'.";
    return { data: { profiles }, text };
  },
};

const profileUseCommand: Command = {
  name: "profile use",
  summary: "Make a profile the default one",
  positionals: [{ name: "name", description: "The profile", required: true }],
  async run(context) {
    const profile = await setDefaultProfile(context.ports, { name: context.args.name ?? "" });
    return { data: profile, text: `Profile '${profile.name}' (${profile.origin}) is now the default.` };
  },
};

export const profileCommands: readonly Command[] = [
  loginCommand,
  logoutCommand,
  initCommand,
  statusCommand,
  profileListCommand,
  profileUseCommand,
];
