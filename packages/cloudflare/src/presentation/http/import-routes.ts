import { finishTaskImportUseCase, importTasksUseCase } from "@projectflare/core/application/usecases/import-tasks";
import type { TaskImportPorts } from "@projectflare/core/ports/task-import";
import type { Env } from "../../infrastructure/cloudflare/env";
import { createTaskImportPorts } from "../../infrastructure/adapters";
import { taskFlowPorts } from "../jobs/task-flow";
import type { RouteContext, RouteHandlers } from "./api-route";
import { readJsonObject } from "./request-body";
import { json } from "./responses";

function importPorts(env: Env): TaskImportPorts {
  return { ...taskFlowPorts(env), ...createTaskImportPorts(env) };
}

/** The project and who imports come from the route, never from the body. */
async function importRequest({ request, params, access }: RouteContext) {
  return { body: await readJsonObject(request), projectId: params.projectId, actorUserId: access.user.id };
}

/**
 * Importing tasks from a CSV file (docs/csv-import.md). The page parses the file and sends its rows, 100 at a
 * time: first with `dryRun` (checked, nothing written), then without (checked again and written). Its last call
 * finishes the import: one audit entry. Editors and above (`authorizeApiRoute` has already checked).
 *
 *   POST /api/projects/:projectId/tasks/import          { importId, dryRun?, rows: [{ line, title, status, ... }] }
 *   POST /api/projects/:projectId/tasks/import/finish   { importId, fileName, skipped, failed, newCategories, newMilestones }
 */
export const importRoutes = {
  "POST /api/projects/:projectId/tasks/import": async (context) => {
    const { body, projectId, actorUserId } = await importRequest(context);
    return json(
      await importTasksUseCase(
        { projectId, actorUserId, importId: body.importId, dryRun: body.dryRun, rows: body.rows },
        importPorts(context.env),
      ),
    );
  },
  "POST /api/projects/:projectId/tasks/import/finish": async (context) => {
    const { body, projectId, actorUserId } = await importRequest(context);
    return json(
      await finishTaskImportUseCase(
        {
          projectId,
          actorUserId,
          importId: body.importId,
          fileName: body.fileName,
          skipped: body.skipped,
          failed: body.failed,
          newCategories: body.newCategories,
          newMilestones: body.newMilestones,
        },
        importPorts(context.env),
      ),
    );
  },
} satisfies RouteHandlers;
