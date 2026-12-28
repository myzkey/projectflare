import type { MilestoneRepository, MilestoneUseCasePorts } from "@projectflare/core/ports/milestones";
import { sql } from "kysely";
import { writtenUnlessTaken } from "../constraint-errors";
import { database } from "../database";
import { raiseTaskChangeSeq, taskChangeSeq } from "../task-changes";
import { milestoneFromRow, milestonePatchToRow, milestoneToRow } from "./milestone-mapper";
import type { Env } from "../../cloudflare/env";
import { systemClock } from "../../clock";

export function createMilestoneUseCasePorts(env: Env): MilestoneUseCasePorts {
  return {
    milestones: createD1MilestoneRepository(env),
    ids: { create: () => crypto.randomUUID() },
    clock: systemClock,
  };
}

export function createD1MilestoneRepository(env: Env): MilestoneRepository {
  return {
    async list(projectId) {
      const { db } = database(env);
      const rows = await db
        .selectFrom("task_milestones as m")
        .leftJoin("tasks as t", "t.milestone_id", "m.id")
        .leftJoin("task_statuses as s", (join) =>
          join.onRef("s.project_id", "=", "t.project_id").onRef("s.id", "=", "t.status"),
        )
        .select([
          "m.id",
          "m.project_id",
          "m.name",
          "m.due_on",
          "m.created_at",
          "m.updated_at",
          (eb) => eb.fn.count<number>("t.id").as("task_count"),
          // Done: in a status marked done, or "done" in a project still on the default statuses.
          sql<number>`SUM(CASE WHEN s.is_done = 1 OR (s.id IS NULL AND t.status = 'done') THEN 1 ELSE 0 END)`.as(
            "done_count",
          ),
        ])
        .where("m.project_id", "=", projectId)
        .groupBy(["m.id", "m.project_id", "m.name", "m.due_on", "m.created_at", "m.updated_at"])
        // By date, undated last; then by name.
        .orderBy(sql`CASE WHEN m.due_on IS NULL THEN 1 ELSE 0 END`)
        .orderBy("m.due_on")
        .orderBy("m.name")
        .execute();
      return rows.map(milestoneFromRow);
    },
    // A name whose key (name_key) another of the project's has, made at the same time: false, nothing written.
    create(milestone) {
      return writtenUnlessTaken(
        database(env).db.insertInto("task_milestones").values(milestoneToRow(milestone)).execute(),
        "name",
      );
    },
    update(milestoneId, patch) {
      return writtenUnlessTaken(
        database(env)
          .db.updateTable("task_milestones")
          .set(milestonePatchToRow(patch))
          .where("id", "=", milestoneId)
          .execute(),
        "name",
      );
    },
    async deleteAndDetachTasks(milestoneId) {
      const { db, batch } = database(env);
      await batch([
        // The tasks it is taken from are changes of the project's list (task-changes.ts).
        raiseTaskChangeSeq(db).where(
          "id",
          "=",
          db.selectFrom("task_milestones").select("project_id").where("id", "=", milestoneId),
        ),
        db
          .updateTable("tasks")
          .set({ milestone_id: null, change_seq: taskChangeSeq })
          .where("milestone_id", "=", milestoneId),
        db.deleteFrom("task_milestones").where("id", "=", milestoneId),
      ]);
    },
  };
}
