import { type Name, parseName } from "./values";

/**
 * A kind of work in a project (design, build, docs); a task is in one or none. The domain's entity: camelCase fields,
 * whatever the database's columns (the repositories' mapper) or the JSON clients read (a presenter).
 */
export type TaskCategory = {
  id: string;
  projectId: string;
  name: string;
  /** #rrggbb. */
  color: string;
  createdAt: string;
  updatedAt: string;
  /** Read with the list: how many of the project's tasks are in it. */
  taskCount?: number;
};

/** A new category's colour when none is given (also one a task or an import makes by name). */
export const defaultCategoryColor = "#2563eb";

/** The longest category name in characters, however the category is made (its own route, a task, an import). */
export const categoryNameMaxLength = 60;

/**
 * A category's name as sent, however the category is made (its own route, a task naming it): a Name of at most
 * `categoryNameMaxLength` characters. Blank is `category_name_required`; `typeCode` answers a value that is not a
 * string (a task's field: `invalid_task_field`).
 */
export function parseCategoryName(value: unknown, options: { field: string; typeCode?: string }): Name {
  return parseName(value, {
    field: options.field,
    max: categoryNameMaxLength,
    codes: { type: options.typeCode, required: "category_name_required", tooLong: "category_name_too_long" },
  });
}
