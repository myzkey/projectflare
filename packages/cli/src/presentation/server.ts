import { resolveConnection } from "../application/connection.ts";
import { CliError } from "../application/errors.ts";
import type { ApiClient, Connection } from "../application/ports.ts";
import type { CommandContext, OptionDefinition } from "./command.ts";

/**
 * What every command that talks to the server shares (docs/cli.md#adding-a-command): its `--profile` and `--project`
 * options, and the API client bound to them.
 */

/** `--profile`, for every command that connects (docs/cli.md#precedence). */
export const profileOption: OptionDefinition = {
  type: "string",
  valueName: "name",
  description: "The profile (default: PROJECTFLARE_PROFILE, .projectflare.json, then the default profile)",
};

/** `--project`, for every command that works in one project. */
export const projectOption: OptionDefinition = {
  type: "string",
  valueName: "id",
  description: "The project id (default: .projectflare.json, then the profile's project)",
};

export function stringOption(context: CommandContext, name: string): string | undefined {
  const value = context.options[name];
  return typeof value === "string" ? value : undefined;
}

/** `--limit`: a whole number from 1 to `max`, 20 when it is not given. */
export function limitOption(context: CommandContext, max: number): number {
  const input = stringOption(context, "limit") ?? "20";
  const limit = Number(input);
  if (!/^[0-9]+$/.test(input) || input.length > String(max).length || limit < 1 || limit > max) {
    throw new CliError("invalid_argument", `--limit: a whole number, 1 to ${max}.`);
  }
  return limit;
}

/** A command's API client and the connection it uses, resolved once for both. */
export interface ServerSession {
  api: ApiClient;
  connection(): Promise<Connection>;
}

/**
 * The API client of this command, and its connection: resolved from `--profile`, `--project` and the rules of
 * docs/cli.md#precedence when first needed, so a command fails with exit 3 or 4 before contacting the server when
 * there is no usable profile or token.
 */
export function serverSession(context: CommandContext): ServerSession {
  const { ports, signal } = context;
  const profile = stringOption(context, "profile");
  const project = stringOption(context, "project");
  let resolved: Promise<Connection> | undefined;
  const connection = () => (resolved ??= resolveConnection(ports, { profile, project, signal }));
  return { api: context.api(connection), connection };
}

/** The API client of this command (see serverSession). */
export function serverClient(context: CommandContext): ApiClient {
  return serverSession(context).api;
}

/** The project of a command that works in one: `--project`, `.projectflare.json` or the profile's (exit 2 if none). */
export async function sessionProject(session: ServerSession): Promise<string> {
  const { projectId } = await session.connection();
  if (projectId) return projectId;
  throw new CliError(
    "missing_argument",
    "No project: pass --project <id> (see 'projectflare project list'), or run 'projectflare init --project <id>'.",
  );
}
