import { type CalendarDate, maxTextBytes, parseCalendarDate, parseText } from "./values";

/**
 * Text fields of a body as sent: each one given (not undefined or null) must be Text (see values/text.ts): a string,
 * well formed, without control characters, at most its length if it has one (and at most `maxTextBytes` bytes
 * always). 400 `invalid_field`, `invalid_text` or `value_too_long`, with the field: a caller's mistake, never a 500.
 */
export function checkTextFields(input: Record<string, unknown>, fields: Record<string, number | null>) {
  for (const [field, max] of Object.entries(fields)) {
    const value = input[field];
    if (value === undefined || value === null) continue;
    parseText(value, { field, max: max ?? maxTextBytes });
  }
}

/**
 * A date that exists, as YYYY-MM-DD (a CalendarDate). A date and time gives its date (clients that send
 * `2026-12-23T00:00:00Z`). Undefined, null and "" pass as they are (keep, or clear).
 */
export function checkDate<T>(value: T, field: string): CalendarDate | Extract<T, undefined | null | ""> {
  if (value === undefined || value === null || value === "") return value as Extract<T, undefined | null | "">;
  return parseCalendarDate(value, { field });
}
