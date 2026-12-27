/**
 * A task template's row and core's TaskTemplate entity, both ways, for D1 and PostgreSQL alike (the same columns):
 * the one place that knows `task_templates`' columns (snake_case, its tags as JSON text, its position a number
 * PostgreSQL may give as text). A list reads the category's name with it.
 */
import type { TaskPriority } from "@projectflare/core/domain/task";
import type { TaskTemplate, TaskTemplateFields } from "@projectflare/core/domain/task-template";
import type { Insertable, Updateable } from "kysely";
import type { Database } from "../database";

type TaskTemplateColumns = Database["task_templates"];

/** A template as the list reads it: every column and its category's name. */
export type TaskTemplateRow = {
  id: string;
  project_id: string;
  name: string;
  title: string;
  description: string;
  priority: string | null;
  category_id: string | null;
  category_name?: string | null;
  tags_json: string | null;
  position: number | string;
  created_by_user_id: string | null;
  created_at: string;
  updated_at: string;
};

/** Tags as stored: a JSON array; anything else reads as none. */
function parseTags(value: string | null): string[] {
  try {
    const parsed: unknown = JSON.parse(value ?? "[]");
    return Array.isArray(parsed) ? parsed.map(String) : [];
  } catch {
    return [];
  }
}

export function taskTemplateFromRow(row: TaskTemplateRow): TaskTemplate {
  return {
    id: row.id,
    projectId: row.project_id,
    name: row.name,
    title: row.title,
    description: row.description,
    // Checked when it was written (a CHECK mirrors core's priorities).
    priority: row.priority as TaskPriority | null,
    categoryId: row.category_id,
    ...(row.category_name === undefined ? {} : { categoryName: row.category_name }),
    tags: parseTags(row.tags_json),
    position: Number(row.position),
    createdByUserId: row.created_by_user_id,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function taskTemplateToRow(template: TaskTemplate): Insertable<TaskTemplateColumns> {
  return {
    id: template.id,
    project_id: template.projectId,
    name: template.name,
    title: template.title,
    description: template.description,
    priority: template.priority,
    category_id: template.categoryId,
    tags_json: JSON.stringify(template.tags),
    position: template.position,
    created_by_user_id: template.createdByUserId,
    created_at: template.createdAt,
    updated_at: template.updatedAt,
  };
}

/** The columns an update writes, `updatedAt` its time. */
export function taskTemplateFieldsToRow(
  fields: TaskTemplateFields,
  updatedAt: string,
): Updateable<TaskTemplateColumns> {
  return {
    name: fields.name,
    title: fields.title,
    description: fields.description,
    priority: fields.priority,
    category_id: fields.categoryId,
    tags_json: JSON.stringify(fields.tags),
    updated_at: updatedAt,
  };
}
