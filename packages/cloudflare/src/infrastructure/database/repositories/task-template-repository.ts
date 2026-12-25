import type { TaskTemplate } from "@projectflare/core/domain/task-template";
import type { TaskTemplateRepository, TaskTemplateUseCasePorts } from "@projectflare/core/ports/task-templates";
import { database, hasDatabase } from "../database";
import type { Env } from "../../cloudflare/env";

export function createTaskTemplateUseCasePorts(env: Env): TaskTemplateUseCasePorts {
  return {
    templates: createTaskTemplateRepository(env),
    ids: { create: () => crypto.randomUUID() },
    clock: { now: () => new Date().toISOString() },
  };
}

function parseTags(value: string | null): string[] {
  try {
    const parsed: unknown = JSON.parse(value ?? "[]");
    return Array.isArray(parsed) ? parsed.map(String) : [];
  } catch {
    return [];
  }
}

export function createTaskTemplateRepository(env: Env): TaskTemplateRepository {
  return {
    async list(projectId) {
      if (!hasDatabase(env)) return [];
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
      return rows.map(({ tags_json, ...row }) => ({
        ...row,
        position: Number(row.position),
        tags: parseTags(tags_json),
      })) as TaskTemplate[];
    },
    async create(template) {
      if (!hasDatabase(env)) return;
      await database(env)
        .db.insertInto("task_templates")
        .values({
          id: template.id,
          project_id: template.project_id,
          name: template.name,
          title: template.title,
          description: template.description,
          priority: template.priority,
          category_id: template.category_id,
          tags_json: JSON.stringify(template.tags),
          position: template.position,
          created_by_user_id: template.created_by_user_id,
          created_at: template.created_at,
          updated_at: template.updated_at,
        })
        .execute();
    },
    async update(templateId, fields) {
      if (!hasDatabase(env)) return;
      await database(env)
        .db.updateTable("task_templates")
        .set({
          name: fields.name,
          title: fields.title,
          description: fields.description,
          priority: fields.priority,
          category_id: fields.category_id,
          tags_json: JSON.stringify(fields.tags),
          updated_at: new Date().toISOString(),
        })
        .where("id", "=", templateId)
        .execute();
    },
    async delete(templateId) {
      if (!hasDatabase(env)) return;
      await database(env).db.deleteFrom("task_templates").where("id", "=", templateId).execute();
    },
    async reorder(projectId, ids) {
      if (!hasDatabase(env) || !ids.length) return;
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
      if (!hasDatabase(env)) return false;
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
