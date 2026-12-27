/**
 * A milestone's rows and core's Milestone entity, both ways, for D1 and PostgreSQL alike (the same columns): the one
 * place that knows `task_milestones`' columns (snake_case; the list's counts as numbers PostgreSQL may give as text).
 * Every write of a name writes its `name_key` too: core's `nameKey`, which the database only keeps unique per project
 * (it never works it out itself).
 */
import type { Milestone } from "@projectflare/core/domain/milestone";
import { nameKey } from "@projectflare/core/domain/names";
import { type CalendarDate, storedValue } from "@projectflare/core/domain/values";
import type { MilestoneUpdatePatch } from "@projectflare/core/ports/milestones";
import type { Insertable, Updateable } from "kysely";
import { type Database, sqlTimestamp } from "../database";

type MilestoneColumns = Database["task_milestones"];

/** A milestone as a read gives it; the list adds its tasks counted. */
export type MilestoneRow = {
  id: string;
  project_id: string;
  name: string;
  due_on: string | null;
  created_at: string;
  updated_at: string;
  task_count?: number | string | null;
  done_count?: number | string | null;
};

export function milestoneFromRow(row: MilestoneRow): Milestone {
  return {
    id: row.id,
    projectId: row.project_id,
    name: row.name,
    // Checked when it was written (or kept as written before the rule): read back as it is.
    dueOn: storedValue<CalendarDate>(row.due_on),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    ...(row.task_count === undefined ? {} : { taskCount: Number(row.task_count ?? 0) }),
    ...(row.done_count === undefined ? {} : { doneCount: Number(row.done_count ?? 0) }),
  };
}

/** A new milestone's columns. */
export function milestoneToRow(milestone: Milestone): Insertable<MilestoneColumns> {
  return {
    id: milestone.id,
    project_id: milestone.projectId,
    name: milestone.name,
    name_key: nameKey(milestone.name),
    due_on: milestone.dueOn,
    created_at: sqlTimestamp(milestone.createdAt),
    updated_at: sqlTimestamp(milestone.updatedAt),
  };
}

/** The columns an update writes. */
export function milestonePatchToRow(patch: MilestoneUpdatePatch): Updateable<MilestoneColumns> {
  return {
    name: patch.name,
    name_key: nameKey(patch.name),
    due_on: patch.dueOn,
    updated_at: sqlTimestamp(patch.updatedAt),
  };
}
