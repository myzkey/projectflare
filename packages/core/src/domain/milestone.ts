import { type CalendarDate, type Name, parseName } from "./values";

/**
 * A point the project works toward (a release, a review), with the date it is due; tasks belong to one or none.
 * The domain's entity: camelCase fields and its date as a CalendarDate, whatever the database's columns (the
 * repositories' mapper) or the JSON clients read (a presenter).
 */
export type Milestone = {
  id: string;
  projectId: string;
  name: string;
  /** Null when it has no date yet. */
  dueOn: CalendarDate | null;
  createdAt: string;
  updatedAt: string;
  /** Read with the list: how many of the project's tasks are in it, and how many of those are done. */
  taskCount?: number;
  doneCount?: number;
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
