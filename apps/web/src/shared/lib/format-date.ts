import type { Locale } from "@/shared/i18n";

/**
 * A time the server gives: ISO 8601 with its zone, or a database's own form with none (2026-12-30 02:39:50), which is
 * UTC. The browser reads a time with no zone as local time, so such times were shown hours off.
 */
export function serverTime(value: string): Date {
  const zoneless = /^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?$/.test(value);
  return new Date(zoneless ? `${value.replace(" ", "T")}Z` : value);
}

export function formatDate(value: string, locale: Locale) {
  return new Intl.DateTimeFormat(locale === "pseudo" ? "en" : locale, {
    calendar: "gregory",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(serverTime(value));
}

// Formatters of formatShortDate by locale and with or without the year: making one is slow, and long lists (the
// Gantt chart's date columns) format thousands of dates.
const shortDateFormats = new Map<string, Intl.DateTimeFormat>();

/** Keep date-only values in their calendar day, while using the reader's date order and numerals. */
export function formatShortDate(value: string, locale: Locale = "en", now = new Date()) {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(value);
  if (!match) return value;
  const date = new Date(`${match[0]}T00:00:00Z`);
  if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== match[0]) return value;
  const withYear = Number(match[1]) !== now.getFullYear();
  const key = `${locale}|${withYear}`;
  let format = shortDateFormats.get(key);
  if (!format) {
    format = new Intl.DateTimeFormat(locale === "pseudo" ? "en" : locale, {
      year: withYear ? "numeric" : undefined,
      month: "2-digit",
      day: "2-digit",
      calendar: "gregory",
      timeZone: "UTC",
    });
    shortDateFormats.set(key, format);
  }
  return format.format(date);
}

/** A month or day of two digits: 08. */
const twoDigits = (part: number | undefined) => String(part ?? "").padStart(2, "0");

/**
 * A calendar day with its weekday, for details and headings: 12/08（火） or Tue, Dec 8; with the year when it is
 * not this year (2027/01/15（金）, Fri, Jan 15, 2027).
 */
export function formatLongDate(value: string, locale: Locale, now = new Date()) {
  const [year, month, day] = value.slice(0, 10).split("-").map(Number);
  const date = new Date(year, (month ?? 1) - 1, day ?? 1);
  const otherYear = year !== now.getFullYear();
  if (locale === "ja") {
    const weekday = new Intl.DateTimeFormat("ja-JP", { weekday: "short" }).format(date);
    return `${otherYear ? `${year}/` : ""}${twoDigits(month)}/${twoDigits(day)}（${weekday}）`;
  }
  const options: Intl.DateTimeFormatOptions = {
    calendar: "gregory",
    weekday: "short",
    month: "short",
    day: "numeric",
    ...(otherYear ? { year: "numeric" } : {}),
  };
  try {
    return new Intl.DateTimeFormat(locale, options).format(date);
  } catch {
    return new Intl.DateTimeFormat("en", options).format(date);
  }
}

export function formatTime(value: string, locale: Locale) {
  const options: Intl.DateTimeFormatOptions = { hour: "2-digit", minute: "2-digit" };
  try {
    return new Intl.DateTimeFormat(locale, options).format(serverTime(value));
  } catch {
    return new Intl.DateTimeFormat("en", options).format(serverTime(value));
  }
}

/** A local calendar day as YYYY-MM-DD, for grouping timestamps by day. */
export function localDayKey(value: string | Date) {
  const date = typeof value === "string" ? serverTime(value) : value;
  const pad = (part: number) => String(part).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}
