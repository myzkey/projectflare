import { finishTaskImportUseCase, importTasksUseCase } from "@projectflare/core/application/usecases/import-tasks";
import type { TaskImportPorts } from "@projectflare/core/ports/task-import";
import type { Env } from "../../infrastructure/cloudflare/env";
import { createTaskImportPorts } from "../../infrastructure/database/repositories/task-import-repository";
import { taskFlowPorts } from "../automation/task-flow";
import type { RouteContext, RouteHandlers } from "./api-route";
import { readJsonObject } from "./request-body";
import { json } from "./responses";

function importPorts(env: Env): TaskImportPorts {
  return { ...taskFlowPorts(env), ...createTaskImportPorts(env) };
}

const body = (context: RouteContext) => readJsonObject(context.request);

/**
 * Importing tasks from a CSV file (docs/csv-import.md). The page parses the file and sends its rows, 100 at a
 * time: first with `dryRun` (checked, nothing written), then without (checked again and written). Its last call
 * finishes the import: one audit entry. Editors and above (`authorizeApiRoute` has already checked).
 *
 *   POST /api/projects/:projectId/tasks/import          { importId, dryRun?, rows: [{ line, title, status, ... }] }
 *   POST /api/projects/:projectId/tasks/import/finish   { importId, fileName, skipped, failed, newCategories, newMilestones }
 */
export const importRoutes = {
  "POST /api/projects/:projectId/tasks/import": async (context) =>
    json(
      await importTasksUseCase(
        { ...(await body(context)), projectId: context.params.projectId, actorUserId: context.access.user.id } as never,
        importPorts(context.env),
      ),
    ),
  "POST /api/projects/:projectId/tasks/import/finish": async (context) =>
    json(
      await finishTaskImportUseCase(
        { ...(await body(context)), projectId: context.params.projectId, actorUserId: context.access.user.id } as never,
        importPorts(context.env),
      ),
    ),
} satisfies RouteHandlers;
