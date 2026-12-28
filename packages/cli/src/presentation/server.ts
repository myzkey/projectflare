import { resolveConnection } from "../application/connection.ts";
import type { ApiClient } from "../application/ports.ts";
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

/**
 * The API client of this command: its connection (profile, origin, token, project) is resolved from `--profile`,
 * `--project` and the rules of docs/cli.md#precedence when the first request is sent, so a command fails with exit 3
 * or 4 before contacting the server when there is no usable profile or token.
 */
export function serverClient(context: CommandContext): ApiClient {
  const { ports, signal } = context;
  const profile = stringOption(context, "profile");
  const project = stringOption(context, "project");
  return context.api(() => resolveConnection(ports, { profile, project, signal }));
}
