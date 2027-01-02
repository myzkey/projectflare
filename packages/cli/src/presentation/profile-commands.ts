import { redact } from "../application/redact.ts";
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
import { type Identity, readMe } from "../application/server-data.ts";
import type { Command } from "./command.ts";
import { profileOption, projectOption, serverClient, stringOption } from "./server.ts";
import { labelled, plain } from "./table.ts";

/** Who the token acts as, for people: never the token itself. */
function identityLines(identity: Identity): string[] {
  const { user, organization, token } = identity;
  const lines = [`Signed in as ${plain(user.name)} <${plain(user.email)}>.`];
  if (organization) {
    const name = organization.name ? `${plain(organization.name)} (${plain(organization.id)})` : plain(organization.id);
    lines.push(`Organization: ${name}${organization.role ? `, role ${plain(organization.role)}` : ""}`);
  }
  if (token) {
    const access =
      token.accessLevel === "read"
        ? "read only"
        : token.accessLevel === "write"
          ? "read and write"
          : plain(token.accessLevel);
    const scope =
      token.projectIds === null
        ? "all projects the user can open"
        : `projects ${token.projectIds.map(plain).join(", ") || "(none)"}`;
    lines.push(`Token: ${access}; ${scope}`);
  }
  return lines;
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
    "no-verify": {
      type: "boolean",
      description: "Store the token without asking the server who it is (GET /api/cli/me)",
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
      verify:
        context.options["no-verify"] === true
          ? undefined
          : (connection) =>
              readMe(
                context.api(async () => connection),
                context.signal,
              ),
    });
    // A warning is a diagnostic: stderr in text mode, `warning` of the data with --json.
    if (result.warning && !context.json) context.ports.io.stderr(`projectflare: warning: ${redact(result.warning)}\n`);
    const lines = [
      `Saved the token for ${result.origin} in ${storageLabels[result.storage]}, profile '${result.profile}'${result.default ? " (default)" : ""}.`,
      ...(result.previousOrigin
        ? [`The profile pointed to ${result.previousOrigin} before; that token was removed.`]
        : []),
      ...(result.projectId ? [`Project: ${result.projectId}`] : []),
      ...(result.identity
        ? identityLines(result.identity)
        : result.verification === "skipped"
          ? ["The token was not checked with the server (--no-verify)."]
          : []),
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
  options: {
    profile: profileOption,
    project: projectOption,
    check: {
      type: "boolean",
      description: "Also ask the server who the token is (GET /api/cli/me); fails as the request does",
    },
  },
  async run(context) {
    const offline = await status(context.ports, {
      profile: stringOption(context, "profile"),
      project: stringOption(context, "project"),
      signal: context.signal,
    });
    // Only with --check: plain `status` never contacts the server.
    const identity = context.options.check === true ? await readMe(serverClient(context), context.signal) : null;
    const result = { ...offline, server: identity ? { reachable: true, identity } : null };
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
    const text = rows.map(([key, value]) => labelled(key, value, 12));
    if (identity) text.push(labelled("Server", "reachable", 12), ...identityLines(identity).map((line) => `  ${line}`));
    return { data: result, text: text.join("\n") };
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
