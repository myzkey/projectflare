import type { Locale } from "@/shared/i18n";

export function formatDate(value: string, locale: Locale) {
  return new Intl.DateTimeFormat(locale === "ja" ? "ja-JP" : "en", {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(value));
}

/** A month or day of two digits: 08. */
const twoDigits = (part: number | undefined) => String(part ?? "").padStart(2, "0");

/**
 * A calendar day in tables and lists, as numbers of two digits: 12/08 (2027/01/10 in another year than this one).
 * The same in every language, so columns line up.
 */
export function formatShortDate(value: string, _locale?: Locale, now = new Date()) {
  const [year, month, day] = value.slice(0, 10).split("-").map(Number);
  const monthDay = `${twoDigits(month)}/${twoDigits(day)}`;
  return year === now.getFullYear() ? monthDay : `${year}/${monthDay}`;
}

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
