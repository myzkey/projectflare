import { ApplicationError } from "./errors";
import { checkDate } from "./input-checks";
import { hasTooLongTag, splitTags, taskTagLimits } from "./task";
import { type CalendarDate, maxIdLength, parseDateRange, parseHttpUrl, parseText } from "./values";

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

/** The dates of checked task values: a CalendarDate, or what was sent for none (left out, null or ""). */
type CheckedTaskDates<T extends TaskValues> = {
  startsOn: CalendarDate | Extract<T["startsOn"], undefined | null | "">;
  dueOn: CalendarDate | Extract<T["dueOn"], undefined | null | "">;
};

/** Task fields that link to elsewhere: http(s) URLs only, as they are shown as links. */
const taskUrlFields = ["externalUrl", "githubIssueUrl", "backlogIssueUrl"] as const;

/**
 * Checks what a caller sent for a task, the same for every way in, and gives it back with its dates as YYYY-MM-DD
 * (CalendarDate) and its URLs trimmed. A field left out (or null) is not checked: it keeps or clears the value as the
 * use case says. Errors are 400 with the field: `invalid_task_field` (not a string), `invalid_text` (a control
 * character or broken text), `value_too_long` (also for a tag over taskTagLimits.length), `invalid_url` (not http or
 * https), `invalid_priority`, `invalid_progress` (not a number from 0 to 100), `invalid_date` (not a date that exists),
 * `due_before_start` (both dates sent, the start after the due date).
 */
export function checkTaskValues<T extends TaskValues>(input: T): T & CheckedTaskDates<T> {
  const fail = (code: string, field: string): never => {
    throw new ApplicationError(code, 400, { field });
  };
  const codes = { type: "invalid_task_field" };
  const given = (field: keyof TaskValues) => input[field] !== undefined && input[field] !== null;
  for (const field of ["title", "description", "source"] as const) {
    if (given(field)) parseText(input[field], { field, max: taskTextLimits[field], codes });
  }
  for (const field of ["status", "assigneeUserId", "parentTaskId", "categoryId", "milestoneId"] as const) {
    if (given(field)) parseText(input[field], { field, max: maxIdLength, codes });
  }
  const urls: Partial<Record<(typeof taskUrlFields)[number], unknown>> = {};
  for (const field of taskUrlFields) {
    const value = input[field];
    // "" stores no link, as before.
    if (value === undefined || value === null || value === "") continue;
    if (typeof value === "string" && !value.trim()) urls[field] = "";
    else urls[field] = parseHttpUrl(value, { field, max: taskTextLimits[field], codes });
  }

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
  for (const tag of splitTags(tags)) parseText(tag, { field: "tags", max: taskTagLimits.length, codes });
  const startsOn = checkDate(input.startsOn, "startsOn");
  const dueOn = checkDate(input.dueOn, "dueOn");
  parseDateRange(startsOn || null, dueOn || null);
  return { ...input, ...urls, startsOn, dueOn };
}
