/**
 * Value objects: what a request sends becomes one of these only through its parse function, which refuses anything
 * else with `400 { error, field }` (an ApplicationError). Use cases parse at their edge and pass the branded values on,
 * so a port that takes a Name or a CalendarDate cannot be handed a raw string by mistake. See docs/architecture.md.
 */
export { type Brand, type FieldOptions, invalid, storedValue } from "./brand";
export {
  type Email,
  type HttpUrl,
  maxEmailLength,
  maxTextBytes,
  maxUrlLength,
  type Name,
  parseEmail,
  parseHttpUrl,
  parseName,
  parseText,
  type Text,
  type TextCodes,
  type TextOptions,
  utf8ByteLength,
} from "./text";
export { type HexColor, parseHexColor } from "./color";
export { type CalendarDate, type DateRange, parseCalendarDate, parseDateRange } from "./date";
export {
  type Id,
  type Integer,
  listLimit,
  maxIdLength,
  maxPosition,
  parseBoolean,
  parseEnum,
  parseId,
  parseInteger,
  parsePosition,
  type Position,
} from "./scalars";

/** Whether a request sent nothing for a field: left out, null, or a string of only spaces. */
export function isBlank(value: unknown): boolean {
  return value === undefined || value === null || (typeof value === "string" && !value.trim());
}

/**
 * A field a request may leave out or clear: undefined (left out) stays undefined, null and "" become null (cleared),
 * anything else goes through `parse`.
 */
export function parseOptional<T>(value: unknown, parse: (value: unknown) => T): T | null | undefined {
  if (value === undefined) return undefined;
  if (value === null || value === "") return null;
  return parse(value);
}
