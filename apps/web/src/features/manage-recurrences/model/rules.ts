import { upcomingOccurrences } from "@projectflare/core/domain/recurrence";
import type { RecurrenceRule } from "@/shared/api";
import { recurrenceOrdinal } from "../i18n/ordinal-forms";

/** ISO weekdays, Monday first. */
export const weekdays = [1, 2, 3, 4, 5, 6, 7] as const;

/** A weekday's name in the reader's language (2024-01-01 was a Monday). */
export function weekdayName(weekday: number, locale: string, width: "short" | "long" = "short") {
  return new Intl.DateTimeFormat(locale === "pseudo" ? "en" : locale, { weekday: width, timeZone: "UTC" }).format(
    Date.UTC(2024, 0, weekday),
  );
}

/** A local date ("YYYY-MM-DD") as the reader writes it, with its weekday: "1月5日(月)". */
export function formatOccurrence(date: string, locale: string) {
  const [year, month, day] = date.split("-").map(Number);
  return new Intl.DateTimeFormat(locale === "pseudo" ? "en" : locale, {
    calendar: "gregory",
    year: year === new Date().getFullYear() ? undefined : "numeric",
    month: "short",
    day: "numeric",
    weekday: "short",
    timeZone: "UTC",
  }).format(Date.UTC(year as number, (month as number) - 1, day as number));
}

/** The feature's `t` (its `rule.*` strings). */
export type RuleStrings = (key: `rule.${string}`, values?: Record<string, string | number>) => string;

/** A rule in words: "2週間ごと 月・木", "Monthly on the last Friday". */
export function describeRule(rule: RecurrenceRule, t: RuleStrings, locale: string): string {
  const count = rule.interval;
  if (rule.freq === "daily") return count === 1 ? t("rule.daily") : t("rule.everyDays", { count });
  if (rule.freq === "weekly") {
    const days = rule.weekdays.map((day) => weekdayName(day, locale)).join(t("rule.separator"));
    return count === 1 ? t("rule.weekly", { days }) : t("rule.everyWeeks", { count, days });
  }
  if ("day" in rule)
    return count === 1 ? t("rule.monthlyDay", { day: rule.day }) : t("rule.everyMonthsDay", { count, day: rule.day });
  const nth =
    recurrenceOrdinal(rule.week, rule.weekday, locale) ??
    (rule.week === -1 ? t("rule.last") : t("rule.nth", { n: rule.week }));
  const weekday = weekdayName(rule.weekday, locale, "long");
  return count === 1
    ? t("rule.monthlyWeekday", { nth, weekday })
    : t("rule.everyMonthsWeekday", { count, nth, weekday });
}

/**
 * The next dates a recurrence would make, as of now: the same calculation the server does for its next run, so
 * the preview and the saved recurrence agree. Empty while the settings are not valid yet.
 */
export function previewOccurrences(
  schedule: { rule: RecurrenceRule; startsOn: string; endsOn: string | null; timezone: string },
  count = 5,
  now = new Date().toISOString(),
): string[] {
  try {
    return upcomingOccurrences({ ...schedule, rule: { ...schedule.rule, version: 1 } as never }, now, count);
  } catch {
    return [];
  }
}

/** The time zones this browser knows, with `current` among them. */
export function timeZones(current: string): string[] {
  const known =
    typeof Intl.supportedValuesOf === "function" ? Intl.supportedValuesOf("timeZone") : ["UTC", "Asia/Tokyo"];
  return known.includes(current) ? known : [current, ...known];
}

export function browserTimeZone(): string {
  return Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
}
