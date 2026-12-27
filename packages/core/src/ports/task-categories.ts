import type { TaskCategory } from "../domain/task-category";
import type { Name } from "../domain/values";
import type { Clock } from "./clock";

export type TaskCategoryRepository = {
  /** The project's categories, by name, with their tasks counted. */
  list(projectId: string): Promise<TaskCategory[]>;
  /**
   * Stores the category as given, its times (the use case's clock) too, with its name's `nameKey` (domain/names.ts)
   * kept unique per project. Returns false, storing nothing, when another category of the project has that key: one
   * made under the same name (case aside) since the use case read the list.
   */
  create(category: TaskCategory): Promise<boolean>;
  /** Writes the patch; false, changing nothing, when another category of the project has the name's `nameKey`. */
  update(categoryId: string, patch: TaskCategoryUpdatePatch): Promise<boolean>;
  /**
   * Removes the category and, in the same step, takes its tasks and templates out of it: only their category is
   * cleared (no history event, version or updated time is written for them).
   */
  deleteAndDetachTasksAndTemplates(categoryId: string): Promise<void>;
};

/** What a category's update writes: its name, its colour and the use case's clock time. */
export type TaskCategoryUpdatePatch = { name: Name; color: string; updatedAt: string };

export type TaskCategoryUseCasePorts = {
  categories: TaskCategoryRepository;
  ids: { create(): string };
  clock: Clock;
};
