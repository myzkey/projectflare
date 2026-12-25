import { ApplicationError } from "./errors";

/**
 * Text fields of a body as sent: each one given (not undefined or null) must be a string, at most its length if it
 * has one. 400 `invalid_field` or `value_too_long`, with the field: a caller's mistake, never a 500.
 */
export function checkTextFields(input: Record<string, unknown>, fields: Record<string, number | null>) {
  for (const [field, max] of Object.entries(fields)) {
    const value = input[field];
    if (value === undefined || value === null) continue;
    if (typeof value !== "string") throw new ApplicationError("invalid_field", 400, { field });
    if (max !== null && value.length > max) throw new ApplicationError("value_too_long", 400, { field });
  }
}

/**
 * A date that exists, as YYYY-MM-DD. A date and time gives its date (clients that send `2026-12-23T00:00:00Z`).
 * Undefined, null and "" pass as they are (keep, or clear).
 */
export function checkDate(value: unknown, field: string): unknown {
  if (value === undefined || value === null || value === "") return value;
  const match =
    typeof value === "string" ? /^(\d{4})-(\d{2})-(\d{2})(?:[T ][\d:.]+(?:Z|[+-]\d{2}:?\d{2})?)?$/.exec(value) : null;
  if (!match) throw new ApplicationError("invalid_date", 400, { field });
  const [, year, month, day] = match.map(Number) as [number, number, number, number];
  const date = new Date(Date.UTC(year, month - 1, day));
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) {
    throw new ApplicationError("invalid_date", 400, { field });
  }
  return (value as string).slice(0, 10);
}
