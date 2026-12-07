import type { Locale } from "@projectflare/admin";

export function formatDate(value: string, locale: Locale) {
  return new Intl.DateTimeFormat(locale === "ja" ? "ja-JP" : "en", {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(value));
}

export function formatShortDate(value: string, locale: Locale) {
  const [year, month, day] = value.slice(0, 10).split("-").map(Number);
  const date = new Date(year, (month ?? 1) - 1, day ?? 1);
  try {
    return new Intl.DateTimeFormat(locale, { month: "short", day: "numeric" }).format(date);
  } catch {
    return new Intl.DateTimeFormat("en", { month: "short", day: "numeric" }).format(date);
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
