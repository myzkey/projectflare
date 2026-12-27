import type { TaskTemplateRepository } from "@projectflare/core/ports/task-templates";
import { database } from "../database";
import { insertWithinProjectLimit } from "../within-limit";
import type { Env } from "../../cloudflare/env";
import { taskTemplateFieldsToRow, taskTemplateFromRow, taskTemplateToRow } from "./task-template-mapper";

export function createTaskTemplateRepository(env: Env): TaskTemplateRepository {
  return {
    async list(projectId) {
      const rows = await database(env)
        .db.selectFrom("task_templates as t")
        .leftJoin("task_categories as c", "c.id", "t.category_id")
        .select([
          "t.id",
          "t.project_id",
          "t.name",
          "t.title",
          "t.description",
          "t.priority",
          "t.category_id",
          "c.name as category_name",
          "t.tags_json",
          "t.position",
          "t.created_by_user_id",
          "t.created_at",
          "t.updated_at",
        ])
        .where("t.project_id", "=", projectId)
        .orderBy("t.position")
        .orderBy("t.created_at")
        .execute();
      return rows.map(taskTemplateFromRow);
    },
    async create(template, maxTemplates) {
      return insertWithinProjectLimit(database(env), {
        table: "task_templates",
        row: taskTemplateToRow(template),
        projectId: template.projectId,
        max: maxTemplates,
      });
    },
    async update(templateId, fields, updatedAt) {
      await database(env)
        .db.updateTable("task_templates")
        .set(taskTemplateFieldsToRow(fields, updatedAt))
        .where("id", "=", templateId)
        .execute();
    },
    async delete(templateId) {
      await database(env).db.deleteFrom("task_templates").where("id", "=", templateId).execute();
    },
    async reorder(projectId, ids) {
      if (!ids.length) return;
      const { db, batch } = database(env);
      await batch(
        ids.map((id, index) =>
          db
            .updateTable("task_templates")
            .set({ position: index + 1 })
            .where("id", "=", id)
            .where("project_id", "=", projectId),
        ),
      );
    },
    async categoryExists(projectId, categoryId) {
      const row = await database(env)
        .db.selectFrom("task_categories")
        .select("id")
        .where("id", "=", categoryId)
        .where("project_id", "=", projectId)
        .executeTakeFirst();
      return Boolean(row);
    },
  };
}
