import { projectMembersOf } from "@projectflare/core/domain/access";
import type { TaskFlowPorts } from "@projectflare/core/ports/task-flow";
import type { TaskImportPorts } from "@projectflare/core/ports/task-import";
import { database } from "../database";
import type { Env } from "../../cloudflare/env";
import { createD1AuditLog } from "./audit-log-repository";
import { createD1MemberRepository } from "./member-repository";
import { projectWorkspaceId } from "./project-repository";
import { createTasksInOrder } from "./task-repository";

/**
 * What a CSV import reads and writes besides the task flow's ports (docs/csv-import.md): plain persistence. Who owns
 * an import and whether it is finished are decided by `importTasksUseCase` / `finishTaskImportUseCase` from what
 * these return.
 */
export function createTaskImportPorts(env: Env): Omit<TaskImportPorts, keyof TaskFlowPorts> {
  const members = createD1MemberRepository(env);
  return {
    people: {
      listProjectMembers: async (projectId) => projectMembersOf(await members.listProjectMemberships(projectId)),
    },
    writer: { createMany: (items) => createTasksInOrder(env, items) },
    audit: createD1AuditLog(env),
    workspaceOf: (projectId) => projectWorkspaceId(env, projectId),
    async countImported(projectId, importId) {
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
