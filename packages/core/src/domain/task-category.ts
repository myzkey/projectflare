import { type Name, parseName } from "./values";

/** A kind of work in a project (design, build, docs); a task is in one or none. */
export type TaskCategory = {
  id: string;
  project_id: string;
  name: string;
  /** #rrggbb. */
  color: string;
  created_at: string;
  updated_at: string;
  /** How many of the project's tasks are in it. */
  task_count?: number;
};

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
