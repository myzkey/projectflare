/**
 * The overdue scan's rows and core's OverdueTask, both ways, for D1 and PostgreSQL alike (the same columns): the
 * columns a scan reads from `tasks` and the record it writes to `automation_overdue_checks`.
 */
import type { OverdueTask } from "@projectflare/core/domain/automation";
import type { Insertable } from "kysely";
import type { Database } from "../database";

/** A task as the scan reads it. */
export type OverdueTaskRow = { id: string; project_id: string; due_on: string | null; updated_at: string };

export function overdueTaskFromRow(row: OverdueTaskRow): OverdueTask {
  // The scan only takes tasks with a due date (`due_on IS NOT NULL`).
  return { id: row.id, projectId: row.project_id, dueOn: row.due_on as string, updatedAt: row.updated_at };
}

/** The record that the task was sent for its due date as it is now. */
export function overdueCheckToRow(task: OverdueTask, now: string): Insertable<Database["automation_overdue_checks"]> {
  return { task_id: task.id, due_on: task.dueOn, task_updated_at: task.updatedAt, checked_at: now };
}
