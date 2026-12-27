/**
 * How HTTP shows a task template: core's TaskTemplate as the JSON clients have always read (snake_case keys, which
 * `json()` turns into camelCase on the way out, as it does for every answer). The one place that knows this shape.
 */
import type { TaskPriority } from "@projectflare/core/domain/task";
import type { TaskTemplate } from "@projectflare/core/domain/task-template";

export type TaskTemplateJson = {
  id: string;
  project_id: string;
  name: string;
  title: string;
  description: string;
  priority: TaskPriority | null;
  category_id: string | null;
  category_name?: string | null;
  tags: string[];
  position: number;
  created_by_user_id: string | null;
  created_at: string;
  updated_at: string;
};

export function presentTaskTemplate(template: TaskTemplate): TaskTemplateJson {
  return {
    id: template.id,
    project_id: template.projectId,
    name: template.name,
    title: template.title,
    description: template.description,
    priority: template.priority,
    category_id: template.categoryId,
    ...(template.categoryName === undefined ? {} : { category_name: template.categoryName }),
    tags: template.tags,
    position: template.position,
    created_by_user_id: template.createdByUserId,
    created_at: template.createdAt,
    updated_at: template.updatedAt,
  };
}

export function presentTaskTemplates(templates: TaskTemplate[]): TaskTemplateJson[] {
  return templates.map(presentTaskTemplate);
}
