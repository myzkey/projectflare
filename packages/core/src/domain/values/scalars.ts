import { type Brand, type FieldOptions, invalid } from "./brand";
import { parseText, type TextCodes } from "./text";

/** A whole number within the range it was parsed for. */
export type Integer = Brand<number, "Integer">;
/** A place in an ordered list: 1, 2, 3 … up to `maxPosition`. */
export type Position = Brand<number, "Integer" | "Position">;
/** The id of a row, as a request names it: checked to be a short string, not yet found. */
export type Id = Brand<string, "Text" | "Id">;

/**
 * A finite whole number from `min` to `max`, sent as a JSON number: "3", 1.5, NaN and 1e20 are refused. Code
 * `invalid_field` (`code` for another). Keep `max` within 2,147,483,647 for a PostgreSQL integer column.
 */
export function parseInteger(
  value: unknown,
  options: FieldOptions & { min: number; max: number; code?: string },
): Integer {
  if (typeof value !== "number" || !Number.isInteger(value) || value < options.min || value > options.max) {
    invalid(options.code ?? "invalid_field", options.field);
  }
  return value as Integer;
}

/**
 * How many rows a list request gets: the number asked for (`?limit=`, or an MCP tool's `limit`), its fraction cut
 * off, from 1 to `max`; `fallback` when none, 0 or not a number is given. Lenient on purpose: a list is only read,
 * so a bad limit gives the default, never an error. Every list's limit is read here, with the list's own default and
 * maximum (docs/architecture.md, "Lists and pages").
 */
export function listLimit(value: unknown, fallback = 50, max = 200): number {
  return Math.min(Math.max(Math.trunc(Number(value)) || fallback, 1), max);
}

/** The highest position any ordered list takes (statuses, templates, saved views): far below an int4's limit. */
export const maxPosition = 100_000;

/** A position from 1 to `maxPosition`. */
export function parsePosition(value: unknown, options: FieldOptions & { code?: string }): Position {
  return parseInteger(value, { ...options, min: 1, max: maxPosition }) as Position;
}

/** true or false, and nothing else: the string "false" or the number 0 is refused rather than read as truthy. */
export function parseBoolean(value: unknown, options: FieldOptions & { code?: string }): boolean {
  if (typeof value !== "boolean") invalid(options.code ?? "invalid_field", options.field);
  return value;
}

/** One of the allowed values, exactly (case counts). Code `invalid_field` (`code` for another). */
export function parseEnum<const T extends string>(
  value: unknown,
  allowed: readonly T[],
  options: FieldOptions & { code?: string },
): T {
  if (typeof value !== "string" || !(allowed as readonly string[]).includes(value)) {
    invalid(options.code ?? "invalid_field", options.field);
  }
  return value as T;
}

/** The longest id a request may name (ids here are UUIDs or short prefixed names). */
export const maxIdLength = 200;

/**
 * An id as a request names it: a string, trimmed, not empty, at most 200 characters, no control characters. Empty
 * is `codes.required` (default `value_required`); not a string `codes.type` (default `invalid_field`).
 */
export function parseId(value: unknown, options: FieldOptions & { codes?: TextCodes }): Id {
  const { field, codes = {} } = options;
  if (typeof value !== "string") invalid(codes.type ?? "invalid_field", field);
  const id = parseText(value.trim(), { field, max: maxIdLength, codes });
  if (!id) invalid(codes.required ?? "value_required", field);
  return id as string as Id;
}
