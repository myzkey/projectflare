import type { TaskCategory } from "../domain/task-category";
import type { Name } from "../domain/values";

export type TaskCategoryRepository = {
  /** The project's categories, by name, with their tasks counted. */
  list(projectId: string): Promise<TaskCategory[]>;
  create(category: TaskCategory): Promise<void>;
  update(categoryId: string, patch: { name: Name; color: string }): Promise<void>;
  /**
   * Removes the category and, in the same step, takes its tasks and templates out of it: only their category is
   * cleared (no history event, version or updated time is written for them).
   */
  deleteAndDetachTasksAndTemplates(categoryId: string): Promise<void>;
};

export type TaskCategoryUseCasePorts = {
  categories: TaskCategoryRepository;
  ids: { create(): string };
  clock: { now(): string };
};
