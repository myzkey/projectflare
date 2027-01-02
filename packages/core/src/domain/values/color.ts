import { type Brand, type FieldOptions, invalid } from "./brand";

/** A colour as `#rrggbb`, in lower case. */
export type HexColor = Brand<string, "HexColor">;

/**
 * A colour a request sends: a string of `#` and six hex digits, stored in lower case. Anything else ("red", "#fff",
 * a number) is refused with `code` (default `invalid_field`), never replaced by a default.
 */
export function parseHexColor(value: unknown, options: FieldOptions & { code?: string }): HexColor {
  if (typeof value !== "string" || !/^#[0-9a-fA-F]{6}$/.test(value)) {
    invalid(options.code ?? "invalid_field", options.field);
  }
  return value.toLowerCase() as HexColor;
}
