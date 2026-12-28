import { sql } from "kysely";
import type { SqlDatabase } from "./database";

/**
 * How a write records that it changed tasks, for the list's changes (core `domain/task-changes.ts`,
 * migrations/0046_task_change_seq.sql). A batch that writes tasks first raises their project's
 * `task_change_seq` (this statement, with its WHERE), then gives each task it writes the raised value
 * (`taskChangeSeq` as its `change_seq`). Raised first, so on PostgreSQL the project's row is locked before any task's:
 * two writes of one project take their numbers one after the other, and commit in that order.
 */
export function raiseTaskChangeSeq(db: SqlDatabase["db"]) {
  return db.updateTable("projects").set((eb) => ({ task_change_seq: eb("task_change_seq", "+", 1) }));
}

/** The raised counter of the written task's project: the value of `change_seq` in an UPDATE of `tasks`. */
export const taskChangeSeq = sql<number>`(SELECT p.task_change_seq FROM projects p WHERE p.id = tasks.project_id)`;
