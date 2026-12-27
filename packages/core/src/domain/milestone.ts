import { type Name, parseName } from "./values";

/** A point the project works toward (a release, a review), with the date it is due; tasks belong to one or none. */
export type Milestone = {
  id: string;
  project_id: string;
  name: string;
  /** YYYY-MM-DD, or null when it has no date yet. */
  due_on: string | null;
  created_at: string;
  updated_at: string;
  /** How many of the project's tasks are in it, and how many of those are done. */
  task_count?: number;
  done_count?: number;
};

/** The longest milestone name in characters, however the milestone is made (its own route, a task, an import). */
export const milestoneNameMaxLength = 120;

/**
 * A milestone's name as sent, however the milestone is made (its own route, a task naming it): a Name of at most
 * `milestoneNameMaxLength` characters. Blank is `milestone_name_required`; `typeCode` answers a value that is not a
 * string (a task's field: `invalid_task_field`).
 */
export function parseMilestoneName(value: unknown, options: { field: string; typeCode?: string }): Name {
  return parseName(value, {
    field: options.field,
    max: milestoneNameMaxLength,
    codes: { type: options.typeCode, required: "milestone_name_required", tooLong: "milestone_name_too_long" },
  });
}
