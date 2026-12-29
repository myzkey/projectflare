import { ApplicationError } from "./errors";
import { parseName, parseText } from "./values";
import { normalizePriority, splitTags, type TaskPriority, taskTagLimits } from "./task";

/**
 * Starting values for the new task form, kept per project: a title, a Markdown description, a priority, a category
 * and tags. Only what is the same each time: no assignee, milestone or dates.
 */
export type TaskTemplate = {
  id: string;
  projectId: string;
  name: string;
  title: string;
  description: string;
  priority: TaskPriority | null;
  categoryId: string | null;
  /** The category's name, for showing it (read with the template). */
  categoryName?: string | null;
  tags: string[];
  position: number;
  createdByUserId: string | null;
  createdAt: string;
  updatedAt: string;
};

export type TaskTemplateFields = Pick<
  TaskTemplate,
  "name" | "title" | "description" | "priority" | "categoryId" | "tags"
>;

/** The longest name and title, and the most tags, a template takes. */
export const taskTemplateLimits = { name: 60, title: 200, tags: 20 } as const;

/** The most templates a project has. */
export const maxTemplatesPerProject = 100;

export function checkTemplateName(value: unknown) {
  return parseName(value, {
    field: "name",
    max: taskTemplateLimits.name,
    codes: { type: "template_name_required", required: "template_name_required", tooLong: "template_name_too_long" },
  });
}

/** Kept as typed, so a prefix such as "Bug: " leaves its space for what follows; only blank becomes empty. */
export function checkTemplateTitle(value: unknown) {
  const title = typeof value === "string" && value.trim() ? value.trimStart() : "";
  return parseText(title, {
    field: "title",
    max: taskTemplateLimits.title,
    codes: { tooLong: "template_title_too_long" },
  });
}

export function checkTemplateDescription(value: unknown) {
  const description = typeof value === "string" ? value : "";
  return parseText(description, {
    field: "description",
    max: 50_000,
    codes: { tooLong: "template_description_too_long" },
  });
}

export function checkTemplatePriority(value: unknown): TaskPriority | null {
  if (value === null || value === undefined || value === "") return null;
  if (normalizePriority(value) !== value) throw new ApplicationError("template_priority_invalid", 400);
  return value as TaskPriority;
}

/**
 * Tags as a list or "a, b": trimmed, without duplicates, at most 20, each no longer than a task's tag. A task made
 * from the template keeps the first taskTagLimits.count of them.
 */
export function checkTemplateTags(value: unknown): string[] {
  const tags = [...new Set(splitTags(value))];
  if (tags.length > taskTemplateLimits.tags) throw new ApplicationError("template_too_many_tags", 400);
  if (tags.some((tag) => tag.length > taskTagLimits.length)) throw new ApplicationError("template_tag_too_long", 400);
  for (const tag of tags) parseText(tag, { field: "tags", max: taskTagLimits.length });
  return tags;
}
