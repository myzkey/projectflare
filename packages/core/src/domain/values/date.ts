import { type Brand, type FieldOptions, invalid } from "./brand";

/** A day that exists, as YYYY-MM-DD: what tasks, projects and milestones store as their dates (no time, no zone). */
export type CalendarDate = Brand<string, "CalendarDate">;

/** Two dates of the same thing, each optional, the first not after the second. */
export type DateRange = Brand<{ start: CalendarDate | null; end: CalendarDate | null }, "DateRange">;

/**
 * A real day as YYYY-MM-DD (2026-02-31 and 2026-13-01 are refused, not rolled over). A date and time gives its date,
 * as written (clients that send `2026-12-23T00:00:00Z`); anything else is refused. Code `invalid_date`
 * (`code` for another, e.g. `milestone_due_invalid`).
 */
export function parseCalendarDate(value: unknown, options: FieldOptions & { code?: string }): CalendarDate {
  const fail = () => invalid(options.code ?? "invalid_date", options.field);
  if (typeof value !== "string") return fail();
  const match = /^(\d{4})-(\d{2})-(\d{2})(?:[T ]\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:?\d{2})?)?$/.exec(value);
  if (!match) return fail();
  const [, year, month, day] = match.map(Number) as [number, number, number, number];
  const date = new Date(0);
  // setUTCFullYear, unlike Date.UTC, takes years 0-99 as they are.
  date.setUTCFullYear(year, month - 1, day);
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) fail();
  return value.slice(0, 10) as CalendarDate;
}

/**
 * Two dates in order: a start not after the end when both are there. Refused with `due_before_start` on the end's
 * field (`field`, default `dueOn`), as the CSV import reports it; `code` for another.
 */
export function parseDateRange(
  start: CalendarDate | null,
  end: CalendarDate | null,
  options: { field?: string; code?: string } = {},
): DateRange {
  // YYYY-MM-DD strings sort as the days they are.
  if (start && end && start > end) invalid(options.code ?? "due_before_start", options.field ?? "dueOn");
  return { start, end } as DateRange;
}
