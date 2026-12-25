import type { TaskTemplate, TaskTemplateFields } from "../domain/task-template";

export type TaskTemplateRepository = {
  /** The project's templates, in their order, with their category's name. */
  list(projectId: string): Promise<TaskTemplate[]>;
  create(template: TaskTemplate): Promise<void>;
  update(templateId: string, fields: TaskTemplateFields): Promise<void>;
  delete(templateId: string): Promise<void>;
  /** Positions 1…n in the order given. */
  reorder(projectId: string, ids: string[]): Promise<void>;
  /** Whether the category is one of the project's. */
  categoryExists(projectId: string, categoryId: string): Promise<boolean>;
};

export type TaskTemplateUseCasePorts = {
  templates: TaskTemplateRepository;
  ids: { create(): string };
  clock: { now(): string };
};
