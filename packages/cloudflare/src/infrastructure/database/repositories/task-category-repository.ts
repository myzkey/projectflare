import type { TaskCategoryRepository, TaskCategoryUseCasePorts } from "@projectflare/core/ports/task-categories";
import { writtenUnlessTaken } from "../constraint-errors";
import { database } from "../database";
import { raiseTaskChangeSeq, taskChangeSeq } from "../task-changes";
import { taskCategoryFromRow, taskCategoryPatchToRow, taskCategoryToRow } from "./task-category-mapper";
import type { Env } from "../../cloudflare/env";
import { systemClock } from "../../clock";

export function createTaskCategoryUseCasePorts(env: Env): TaskCategoryUseCasePorts {
  return {
    categories: createD1TaskCategoryRepository(env),
    ids: { create: () => crypto.randomUUID() },
    clock: systemClock,
  };
}

export function createD1TaskCategoryRepository(env: Env): TaskCategoryRepository {
  return {
    async list(projectId) {
      const rows = await database(env)
        .db.selectFrom("task_categories as c")
        .leftJoin("tasks as t", "t.category_id", "c.id")
        .select([
          "c.id",
          "c.project_id",
          "c.name",
          "c.color",
          "c.created_at",
          "c.updated_at",
          (eb) => eb.fn.count<number>("t.id").as("task_count"),
        ])
        .where("c.project_id", "=", projectId)
        .groupBy(["c.id", "c.project_id", "c.name", "c.color", "c.created_at", "c.updated_at"])
        .orderBy("c.name")
        .execute();
      return rows.map(taskCategoryFromRow);
    },
    // A name whose key (name_key) another of the project's has, made at the same time: false, nothing written.
    create(category) {
      return writtenUnlessTaken(
        database(env).db.insertInto("task_categories").values(taskCategoryToRow(category)).execute(),
        "name",
      );
    },
    update(categoryId, patch) {
      return writtenUnlessTaken(
        database(env)
          .db.updateTable("task_categories")
          .set(taskCategoryPatchToRow(patch))
          .where("id", "=", categoryId)
          .execute(),
        "name",
      );
    },
    async deleteAndDetachTasksAndTemplates(categoryId) {
      const { db, batch } = database(env);
      await batch([
        // The tasks it is taken from are changes of the project's list (task-changes.ts).
        raiseTaskChangeSeq(db).where(
          "id",
          "=",
          db.selectFrom("task_categories").select("project_id").where("id", "=", categoryId),
        ),
        db
          .updateTable("tasks")
          .set({ category_id: null, change_seq: taskChangeSeq })
          .where("category_id", "=", categoryId),
        db.updateTable("task_templates").set({ category_id: null }).where("category_id", "=", categoryId),
        db.deleteFrom("task_categories").where("id", "=", categoryId),
      ]);
    },
  };
}
