import { ApplicationError } from "../../domain/errors";
import { nameKey } from "../../domain/names";
import { defaultCategoryColor, parseCategoryName, type TaskCategory } from "../../domain/task-category";
import type { TaskCategoryUseCasePorts } from "../../ports/task-categories";
import { type Name, storedValue } from "../../domain/values";

export { defaultCategoryColor };

export function listTaskCategoriesUseCase(projectId: string, ports: TaskCategoryUseCasePorts): Promise<TaskCategory[]> {
  return ports.categories.list(projectId);
}

/** A new category of the project: a name not used by another of its categories, and a colour. */
export async function createTaskCategoryUseCase(
  input: { projectId: string; name?: unknown; color?: unknown },
  ports: TaskCategoryUseCasePorts,
): Promise<TaskCategory> {
  const existing = await ports.categories.list(input.projectId);
  const name = checkName(input.name, existing, null);
  const now = ports.clock.now();
  const category: TaskCategory = {
    id: ports.ids.create(),
    projectId: input.projectId,
    name,
    color: input.color === undefined || input.color === null ? defaultCategoryColor : checkColor(input.color),
    createdAt: now,
    updatedAt: now,
  };
  // The list read above may be stale: one made at the same time under the same name (case aside) is refused alike.
  if (!(await ports.categories.create(category))) throw new ApplicationError("category_name_taken", 409);
  return { ...category, taskCount: 0 };
}

/** Renames a category or changes its colour; what is left out stays as it is. */
export async function updateTaskCategoryUseCase(
  input: { projectId: string; categoryId: string; name?: unknown; color?: unknown },
  ports: TaskCategoryUseCasePorts,
): Promise<TaskCategory> {
  const categories = await ports.categories.list(input.projectId);
  const category = categories.find((item) => item.id === input.categoryId);
  if (!category) throw new ApplicationError("category_not_found", 404);
  const name =
    input.name === undefined ? storedValue<Name>(category.name) : checkName(input.name, categories, category.id);
  const color = input.color === undefined ? category.color : checkColor(input.color);
  const now = ports.clock.now();
  if (!(await ports.categories.update(category.id, { name, color, updatedAt: now }))) {
    throw new ApplicationError("category_name_taken", 409);
  }
  return { ...category, name, color, updatedAt: now };
}

/**
 * Removes a category of the project; its tasks and templates are kept, in no category. Nobody changed those tasks,
 * so their history records nothing: the category's deletion is the change.
 */
export async function deleteTaskCategoryUseCase(
  input: { projectId: string; categoryId: string },
  ports: TaskCategoryUseCasePorts,
): Promise<void> {
  const categories = await ports.categories.list(input.projectId);
  if (!categories.some((item) => item.id === input.categoryId)) throw new ApplicationError("category_not_found", 404);
  await ports.categories.deleteAndDetachTasksAndTemplates(input.categoryId);
}

function checkName(value: unknown, categories: TaskCategory[], selfId: string | null): Name {
  if (value === undefined || value === null) throw new ApplicationError("category_name_required", 400);
  const name = parseCategoryName(value, { field: "name" });
  // Tasks may name their category: two of the same name (case aside) could not be told apart.
  if (categories.some((item) => item.id !== selfId && nameKey(item.name) === nameKey(name))) {
    throw new ApplicationError("category_name_taken", 409);
  }
  return name;
}

function checkColor(value: unknown) {
  if (typeof value !== "string" || !/^#[0-9a-fA-F]{6}$/.test(value)) {
    throw new ApplicationError("category_color_invalid", 400);
  }
  return value.toLowerCase();
}
