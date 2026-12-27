import type { TaskCategory } from "../domain/task-category";
import type { Name } from "../domain/values";

export type TaskCategoryRepository = {
  /** The project's categories, by name, with their tasks counted. */
  list(projectId: string): Promise<TaskCategory[]>;
  create(category: TaskCategory): Promise<void>;
  update(categoryId: string, patch: { name: Name; color: string }): Promise<void>;
  /** Removes the category; its tasks stay, in no category. */
  delete(categoryId: string): Promise<void>;
};

export type TaskCategoryUseCasePorts = {
  categories: TaskCategoryRepository;
  ids: { create(): string };
  clock: { now(): string };
};
