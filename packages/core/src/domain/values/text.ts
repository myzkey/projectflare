import { type Brand, type FieldOptions, invalid } from "./brand";

/** Any text a person or another system sends: a string, well formed, without control characters, bounded. */
export type Text = Brand<string, "Text">;
/** A single line of text, trimmed and not empty: the name or title of something. */
export type Name = Brand<string, "Text" | "Name">;
/** An absolute http: or https: URL. */
export type HttpUrl = Brand<string, "Text" | "HttpUrl">;
/** An email address, trimmed and lower case. */
export type Email = Brand<string, "Text" | "Email">;

/**
 * The most UTF-8 bytes any text value may take. D1 refuses a value (and a row) over 2,000,000 bytes with an error,
 * and a field limit counted in characters lets three bytes through for each CJK character: this keeps every value
 * well inside it, with room for the rest of its row. PostgreSQL has no such limit, so both behave the same.
 */
export const maxTextBytes = 1_500_000;

/** The codes a text check answers with; each defaults to the generic one. */
export type TextCodes = {
  /** Not a string. Default `invalid_field`. */
  type?: string;
  /** Not well formed (a lone surrogate) or a control character. Default `invalid_text`. */
  invalid?: string;
  /** Longer than `max` characters or `maxBytes` bytes. Default `value_too_long`. */
  tooLong?: string;
  /** Empty (for a Name). Default `value_required`. */
  required?: string;
};

export type TextOptions = FieldOptions & {
  /** The most UTF-16 code units (what `String.length` counts, and what the web forms limit). */
  max: number;
  /** The most UTF-8 bytes; at most `maxTextBytes`, which is also the default. */
  maxBytes?: number;
  codes?: TextCodes;
};

// NUL and the other C0 control characters but tab, line feed and carriage return. PostgreSQL refuses NUL in text
// outright, and none of them can be typed or shown.
// oxlint-disable-next-line no-control-regex -- finding control characters is the point
const controlCharacters = /[\u0000-\u0008\u000B\u000C\u000E-\u001F]/;
// Any C0 control character, line breaks and tabs included: a name is one line.
// oxlint-disable-next-line no-control-regex -- finding control characters is the point
const anyControlCharacter = /[\u0000-\u001F\u007F]/;
// A high surrogate not followed by a low one, or a low one without a high one before it: not text in any encoding.
const loneSurrogate = /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/;

/** UTF-8 bytes of a well formed string, counted without encoding it. */
export function utf8ByteLength(value: string): number {
  let bytes = 0;
  for (let index = 0; index < value.length; index++) {
    const code = value.charCodeAt(index);
    if (code < 0x80) bytes += 1;
    else if (code < 0x800) bytes += 2;
    else if (code >= 0xd800 && code <= 0xdbff) {
      // A surrogate pair is one character of four bytes.
      bytes += 4;
      index++;
    } else bytes += 3;
  }
  return bytes;
}

function checkText(value: unknown, options: TextOptions, controls: RegExp): string {
  const { field, codes = {} } = options;
  if (typeof value !== "string") invalid(codes.type ?? "invalid_field", field);
  if (loneSurrogate.test(value) || controls.test(value)) invalid(codes.invalid ?? "invalid_text", field);
  if (value.length > options.max) invalid(codes.tooLong ?? "value_too_long", field);
  const maxBytes = Math.min(options.maxBytes ?? maxTextBytes, maxTextBytes);
  // Each UTF-16 unit is at most three bytes: only a long value needs counting.
  if (value.length * 3 > maxBytes && utf8ByteLength(value) > maxBytes) {
    invalid(codes.tooLong ?? "value_too_long", field);
  }
  return value;
}

/**
 * Text as sent (not trimmed): a string, well formed, no NUL or other C0 control character but tab, LF and CR, at
 * most `max` characters and `maxBytes` UTF-8 bytes. An empty string is text; the caller decides what it means.
 */
export function parseText(value: unknown, options: TextOptions): Text {
  return checkText(value, options, controlCharacters) as Text;
}

/** One line of text, trimmed, not empty, at most `max` characters once trimmed; no control characters at all. */
export function parseName(value: unknown, options: TextOptions): Name {
  const { field, codes = {} } = options;
  if (typeof value !== "string") invalid(codes.type ?? "invalid_field", field);
  const name = checkText(value.trim(), options, anyControlCharacter);
  if (!name) invalid(codes.required ?? "value_required", field);
  return name as Name;
}

/** The longest URL accepted where a field has no smaller limit of its own. */
export const maxUrlLength = 2_000;

/**
 * An absolute http: or https: URL with a host, trimmed, at most `max` characters (default `maxUrlLength`). Any other
 * scheme (javascript:, data:, file:) is refused: these URLs are shown as links. Code `invalid_url` (`codes.invalid`).
 */
export function parseHttpUrl(value: unknown, options: Omit<TextOptions, "max"> & { max?: number }): HttpUrl {
  const { field, codes = {} } = options;
  if (typeof value !== "string") invalid(codes.type ?? "invalid_field", field);
  const url = checkText(value.trim(), { ...options, max: options.max ?? maxUrlLength }, anyControlCharacter);
  const parsed = URL.canParse(url) ? new URL(url) : null;
  if (!parsed || (parsed.protocol !== "https:" && parsed.protocol !== "http:") || !parsed.hostname) {
    invalid(codes.invalid ?? "invalid_url", field);
  }
  return url as HttpUrl;
}

/** The longest email address (RFC 5321's path limit). */
export const maxEmailLength = 254;

/** An email address: trimmed, lower case, at most 254 characters, one @ with a dotted domain. Code `invalid_email`. */
export function parseEmail(value: unknown, options: FieldOptions & { codes?: TextCodes }): Email {
  const { field, codes = {} } = options;
  if (typeof value !== "string") invalid(codes.type ?? "invalid_field", field);
  const email = value.trim().toLowerCase();
  if (email.length > maxEmailLength || anyControlCharacter.test(email) || loneSurrogate.test(email)) {
    invalid(codes.invalid ?? "invalid_email", field);
  }
  if (!/^[^\s@]+@[^\s@.]+(?:\.[^\s@.]+)+$/.test(email)) invalid(codes.invalid ?? "invalid_email", field);
  return email as Email;
}
