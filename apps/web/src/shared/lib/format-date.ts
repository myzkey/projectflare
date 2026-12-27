import type { Locale } from "@/shared/i18n";

export function formatDate(value: string, locale: Locale) {
  return new Intl.DateTimeFormat(locale === "pseudo" ? "en" : locale, {
    calendar: "gregory",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(value));
}

/** Keep date-only values in their calendar day, while using the reader's date order and numerals. */
export function formatShortDate(value: string, locale: Locale = "en", now = new Date()) {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(value);
  if (!match) return value;
  const date = new Date(`${match[0]}T00:00:00Z`);
  if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== match[0]) return value;
  const year = Number(match[1]);
  return new Intl.DateTimeFormat(locale === "pseudo" ? "en" : locale, {
    year: year === now.getFullYear() ? undefined : "numeric",
    month: "2-digit",
    day: "2-digit",
    calendar: "gregory",
    timeZone: "UTC",
  }).format(date);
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
    return new Intl.DateTimeFormat(locale, options).format(new Date(value));
  } catch {
    return new Intl.DateTimeFormat("en", options).format(new Date(value));
  }
}

/** A local calendar day as YYYY-MM-DD, for grouping timestamps by day. */
export function localDayKey(value: string | Date) {
  const date = new Date(value);
  const pad = (part: number) => String(part).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}
