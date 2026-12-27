import { finishTaskImportUseCase, importTasksUseCase } from "@projectflare/core/application/usecases/import-tasks";
import type { TaskImportPorts } from "@projectflare/core/ports/task-import";
import type { Env } from "../../infrastructure/cloudflare/env";
import { database, hasDatabase } from "../../infrastructure/database/database";
import { createD1AuditLog } from "../../infrastructure/database/repositories/audit-log-repository";
import { projectWorkspaceId } from "../../infrastructure/database/repositories/lookups";
import { createD1MemberRepository } from "../../infrastructure/database/repositories/member-repository";
import { createD1MilestoneRepository } from "../../infrastructure/database/repositories/milestone-repository";
import { createD1TaskCategoryRepository } from "../../infrastructure/database/repositories/task-category-repository";
import { createTasksInOrder } from "../../infrastructure/database/repositories/task-repository";
import { taskFlowPorts } from "../automation/task-flow";
import type { RouteContext, RouteHandlers } from "./api-route";
import { readJsonObject } from "./request-body";
import { json } from "./responses";

function importPorts(env: Env): TaskImportPorts {
  const members = createD1MemberRepository(env);
  return {
    ...taskFlowPorts(env),
    people: { listProjectMembers: (projectId) => members.listProjectMembers(projectId) },
    catalog: {
      categories: (projectId) => createD1TaskCategoryRepository(env).list(projectId),
      milestones: (projectId) => createD1MilestoneRepository(env).list(projectId),
    },
    writer: { createMany: (items) => createTasksInOrder(env, items) },
    audit: createD1AuditLog(env),
    workspaceOf: (projectId) => projectWorkspaceId(env, projectId),
    async countImported(projectId, importId) {
      if (!hasDatabase(env)) return 0;
      const row = await database(env)
        .db.selectFrom("task_events")
        .select((eb) => eb.fn.countAll<number>().as("count"))
        .where("project_id", "=", projectId)
        .where("operation_id", "=", importId)
        .where("field", "=", "created")
        .executeTakeFirst();
      return Number(row?.count ?? 0);
    },
    async importActors(projectId, importId) {
      if (!hasDatabase(env)) return [];
      const rows = await database(env)
        .db.selectFrom("task_events")
        .select("actor_user_id")
        .distinct()
        .where("project_id", "=", projectId)
        .where("operation_id", "=", importId)
        .where("field", "=", "created")
        .execute();
      // An event without an actor (not one an import writes) still marks the id as someone else's.
      return rows.map((row) => row.actor_user_id ?? "");
    },
    async finishedBy(projectId, importId) {
      if (!hasDatabase(env)) return null;
      const row = await database(env)
        .db.selectFrom("audit_logs")
        .select("actor_user_id")
        .where("project_id", "=", projectId)
        .where("operation_id", "=", importId)
        .where("action", "=", "tasks.imported")
        .executeTakeFirst();
      return row ? (row.actor_user_id ?? "") : null;
    },
  };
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
