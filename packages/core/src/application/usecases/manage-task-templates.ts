import { ApplicationError } from "../../domain/errors";
import { templateDeletedPauseReason } from "../../domain/recurrence";
import {
  checkTemplateDescription,
  checkTemplateName,
  checkTemplatePriority,
  checkTemplateTags,
  checkTemplateTitle,
  maxTemplatesPerProject,
  type TaskTemplate,
  type TaskTemplateFields,
} from "../../domain/task-template";
import { parseId, parseOptional } from "../../domain/values";
import type { TaskTemplateUseCasePorts } from "../../ports/task-templates";

export type TaskTemplateInput = {
  name?: unknown;
  title?: unknown;
  description?: unknown;
  priority?: unknown;
  categoryId?: unknown;
  tags?: unknown;
};

export function listTaskTemplatesUseCase(projectId: string, ports: TaskTemplateUseCasePorts) {
  return ports.templates.list(projectId);
}

const templateLimitReached = () =>
  new ApplicationError("template_limit_reached", 409, { limit: "templatesPerProject", max: maxTemplatesPerProject });

/** A new template of the project, last in its list. */
export async function createTaskTemplateUseCase(
  input: { projectId: string; userId: string | null } & TaskTemplateInput,
  ports: TaskTemplateUseCasePorts,
): Promise<TaskTemplate> {
  const existing = await ports.templates.list(input.projectId);
  const fields = await checkFields(input.projectId, input, null, ports);
  if (existing.length >= maxTemplatesPerProject) throw templateLimitReached();
  const now = ports.clock.now();
  const template: TaskTemplate = {
    id: ports.ids.create(),
    projectId: input.projectId,
    ...fields,
    position: existing.length + 1,
    createdByUserId: input.userId,
    createdAt: now,
    updatedAt: now,
  };
  // Templates made at once can fill the project since it was counted above: the write counts again, atomically.
  if (!(await ports.templates.create(template, maxTemplatesPerProject))) throw templateLimitReached();
  return (await ports.templates.list(input.projectId)).find((item) => item.id === template.id) ?? template;
}

/** Changes a template; what is left out stays as it is. */
export async function updateTaskTemplateUseCase(
  input: { projectId: string; templateId: string } & TaskTemplateInput,
  ports: TaskTemplateUseCasePorts,
): Promise<TaskTemplate> {
  const template = await find(input.projectId, input.templateId, ports);
  const fields = await checkFields(input.projectId, input, template, ports);
  await ports.templates.update(template.id, fields, ports.clock.now());
  return (await ports.templates.list(input.projectId)).find((item) => item.id === template.id) ?? template;
}

/**
 * Deletes a template. Its recurrences are paused first, with the reason shown ("template_deleted"), instead of
 * making tasks without a template; the user resumes them once they have another template.
 */
export async function deleteTaskTemplateUseCase(
  input: { projectId: string; templateId: string },
  ports: TaskTemplateUseCasePorts,
): Promise<void> {
  await find(input.projectId, input.templateId, ports);
  // Before the delete: once it is gone, its recurrences no longer name it.
  await ports.recurrences.pauseForTemplate(input.templateId, templateDeletedPauseReason, ports.clock.now());
  await ports.templates.delete(input.templateId);
}

/** Puts the project's templates in the order given; it must name each of them once. */
export async function reorderTaskTemplatesUseCase(
  input: { projectId: string; ids: unknown },
  ports: TaskTemplateUseCasePorts,
): Promise<TaskTemplate[]> {
  const templates = await ports.templates.list(input.projectId);
  const ids = Array.isArray(input.ids) ? input.ids.map(String) : [];
  const known = new Set(templates.map((item) => item.id));
  if (ids.length !== known.size || new Set(ids).size !== ids.length || ids.some((id) => !known.has(id))) {
    throw new ApplicationError("template_order_invalid", 400);
  }
  await ports.templates.reorder(input.projectId, ids);
  return ports.templates.list(input.projectId);
}

async function find(projectId: string, templateId: string, ports: TaskTemplateUseCasePorts) {
  const template = (await ports.templates.list(projectId)).find((item) => item.id === templateId);
  if (!template) throw new ApplicationError("template_not_found", 404);
  return template;
}

async function checkFields(
  projectId: string,
  input: TaskTemplateInput,
  current: TaskTemplate | null,
  ports: TaskTemplateUseCasePorts,
): Promise<TaskTemplateFields> {
  const given = (key: keyof TaskTemplateInput) => input[key] !== undefined || !current;
  let categoryId = current?.categoryId ?? null;
  if (given("categoryId")) {
    // null or "" is no category; anything but an id is refused, never read as "no category".
    categoryId = parseOptional(input.categoryId, (value) => parseId(value, { field: "categoryId" })) ?? null;
    if (categoryId && !(await ports.templates.categoryExists(projectId, categoryId))) {
      throw new ApplicationError("category_not_found", 400);
    }
  }
  return {
    name: given("name") ? checkTemplateName(input.name) : (current?.name ?? ""),
    title: given("title") ? checkTemplateTitle(input.title) : (current?.title ?? ""),
    description: given("description") ? checkTemplateDescription(input.description) : (current?.description ?? ""),
    priority: given("priority") ? checkTemplatePriority(input.priority) : (current?.priority ?? null),
    categoryId,
    tags: given("tags") ? checkTemplateTags(input.tags) : (current?.tags ?? []),
  };
}
