import { listProjects } from "../application/server-data.ts";
import type { Command } from "./command.ts";
import { profileOption, serverClient } from "./server.ts";
import { formatTable } from "./table.ts";

/**
 * `projectflare project list`: the projects the token's user can open, as the server lists them (`GET /projects`).
 * The server applies the token's limits: only its organization, and only its projects when it names some.
 */
const projectListCommand: Command = {
  name: "project list",
  summary: "List the projects the API token can open",
  options: { profile: profileOption },
  async run(context) {
    const projects = await listProjects(serverClient(context), context.signal);
    const text = projects.length
      ? formatTable(
          ["ID", "KEY", "NAME", "ORGANIZATION"],
          projects.map((project) => [
            project.id,
            project.key ?? "-",
            project.name,
            project.workspaceName ?? project.workspaceId,
          ]),
        )
      : "No projects. The token may be limited to projects you can no longer open.";
    return { data: projects, text };
  },
};

export const projectCommands: readonly Command[] = [projectListCommand];
