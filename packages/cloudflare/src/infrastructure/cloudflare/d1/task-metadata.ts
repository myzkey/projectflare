import type { Env } from "../env";
import { slugify, stableId } from "../ids";

export async function resolveTaskCategoryId(
  env: Env,
  projectId: string,
  name: string | null | undefined,
): Promise<string | null> {
  const normalized = name?.trim();
  if (!normalized || !env.DB) return null;

  const existing = await env.DB.prepare("SELECT id FROM task_categories WHERE project_id = ? AND name = ?")
    .bind(projectId, normalized)
    .first<{ id: string }>();
  if (existing) return existing.id;

  const id = crypto.randomUUID();
  await env.DB.prepare("INSERT INTO task_categories (id, project_id, name) VALUES (?, ?, ?)")
    .bind(id, projectId, normalized)
    .run();
  return id;
}

export async function resolveTaskMilestoneId(
  env: Env,
  projectId: string,
  name: string | null | undefined,
  dueOn: string | null | undefined,
): Promise<string | null> {
  const normalized = name?.trim();
  if (!normalized || !env.DB) return null;

  const existing = await env.DB.prepare("SELECT id FROM task_milestones WHERE project_id = ? AND name = ?")
    .bind(projectId, normalized)
    .first<{ id: string }>();
  if (existing) return existing.id;

  const id = crypto.randomUUID();
  await env.DB.prepare("INSERT INTO task_milestones (id, project_id, name, due_on) VALUES (?, ?, ?, ?)")
    .bind(id, projectId, normalized, dueOn || null)
    .run();
  return id;
}
