import { ApplicationError } from "./errors";
import { checkDate } from "./input-checks";
import { hasTooLongTag } from "./task";

export { checkDate } from "./input-checks";

/**
 * The longest text each field of a task takes: what a person writes (title, description) and what another system
 * sends with it (where it came from, links to it). Checked for every way in, so nothing stores more.
 */
export const taskTextLimits = {
  title: 500,
  description: 100_000,
  source: 100,
  externalUrl: 2_000,
  githubIssueUrl: 2_000,
  backlogIssueUrl: 2_000,
} as const;

/**
 * The most tasks a project holds (every way of making one: REST, MCP, webhooks, GitHub, imports, recurrences). It
 * bounds what one project's list, board and report load; a project's list returns at most this many.
 */
export const maxTasksPerProject = 10_000;

/** How much of a description a list carries (`description_excerpt`); the whole one comes with the task itself. */
export const taskDescriptionExcerptLength = 200;

/** The answer when a project already holds `maxTasksPerProject` tasks: 409, the same for every way in. */
export function taskLimitReached() {
  return new ApplicationError("limit_reached", 409, { limit: "tasksPerProject", max: maxTasksPerProject });
}

const priorities = ["low", "medium", "high", "urgent"];

/** The values of a task a caller sends (REST, MCP, a webhook), as they come: checked before they are used. */
type TaskValues = {
  title?: unknown;
  description?: unknown;
  status?: unknown;
  priority?: unknown;
  assigneeUserId?: unknown;
  startsOn?: unknown;
  dueOn?: unknown;
  progress?: unknown;
  parentTaskId?: unknown;
  categoryId?: unknown;
  milestoneId?: unknown;
  tags?: unknown;
  source?: unknown;
  externalUrl?: unknown;
  githubIssueUrl?: unknown;
  backlogIssueUrl?: unknown;
};

/**
 * Checks what a caller sent for a task, the same for every way in, and gives it back with its dates as YYYY-MM-DD.
 * A field left out (or null) is not checked: it keeps or clears the value as the use case says. Errors are 400
 * with the field: `invalid_task_field` (not a string), `value_too_long` (also for a tag over taskTagLimits.length),
 * `invalid_priority`, `invalid_progress` (not a number from 0 to 100), `invalid_date` (not a date that exists).
 */
export function checkTaskValues<T extends TaskValues>(input: T): T {
  const fail = (code: string, field: string): never => {
    throw new ApplicationError(code, 400, { field });
  };
  const text = (field: keyof TaskValues, max?: number) => {
    const value = input[field];
    if (value === undefined || value === null) return;
    if (typeof value !== "string") fail("invalid_task_field", field);
    if (max !== undefined && (value as string).length > max) fail("value_too_long", field);
  };
  for (const field of ["title", "description", "source", "externalUrl", "githubIssueUrl", "backlogIssueUrl"] as const) {
    text(field, taskTextLimits[field]);
  }
  for (const field of ["status", "assigneeUserId", "parentTaskId", "categoryId", "milestoneId"] as const) text(field);

  if (input.priority !== undefined && input.priority !== null && input.priority !== "") {
    if (!priorities.includes(input.priority as string)) fail("invalid_priority", "priority");
  }
  if (input.progress !== undefined && input.progress !== null) {
    const progress = input.progress;
    if (typeof progress !== "number" || !Number.isFinite(progress) || progress < 0 || progress > 100) {
      fail("invalid_progress", "progress");
    }
  }
  const tags = input.tags;
  if (tags !== undefined && tags !== null && typeof tags !== "string") {
    if (!Array.isArray(tags) || !tags.every((tag) => typeof tag === "string")) fail("invalid_task_field", "tags");
  }
  // One tag over taskTagLimits.length characters; more than taskTagLimits.count tags keeps the first ones.
  if (hasTooLongTag(tags)) fail("value_too_long", "tags");
  return { ...input, startsOn: checkDate(input.startsOn, "startsOn"), dueOn: checkDate(input.dueOn, "dueOn") };
}
