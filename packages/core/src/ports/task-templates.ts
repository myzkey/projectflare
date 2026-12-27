import type { RecurrenceRepository } from "./recurrences";
import type { TaskTemplate, TaskTemplateFields } from "../domain/task-template";
import type { Clock } from "./clock";

export type TaskTemplateRepository = {
  /** The project's templates, in their order, with their category's name. */
  list(projectId: string): Promise<TaskTemplate[]>;
  /**
   * Stores the template unless the project already holds `maxTemplates` (the use case's limit): false, storing
   * nothing. The count and the insert are one atomic step, so templates made at once never pass the limit.
   */
  create(template: TaskTemplate, maxTemplates: number): Promise<boolean>;
  /** Writes the fields; `updatedAt` is the use case's clock time of the change. */
  update(templateId: string, fields: TaskTemplateFields, updatedAt: string): Promise<void>;
  delete(templateId: string): Promise<void>;
  /** Positions 1…n in the order given. */
  reorder(projectId: string, ids: string[]): Promise<void>;
  /** Whether the category is one of the project's. */
  categoryExists(projectId: string, categoryId: string): Promise<boolean>;
};

export type TaskTemplateUseCasePorts = {
  templates: TaskTemplateRepository;
  /** The recurrences that make tasks from a template: paused when it is deleted. */
  recurrences: Pick<RecurrenceRepository, "pauseForTemplate">;
  ids: { create(): string };
  clock: Clock;
};
