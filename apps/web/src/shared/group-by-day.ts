import type { Locale, Messages } from "@projectflare/admin";
import { formatShortDate, localDayKey } from "@/shared/format-date";

/** Sorts items newest first and groups them under "Today", "Yesterday" or a short date. */
export function groupByDay<T extends { created_at: string }>(items: T[], messages: Messages, locale: Locale) {
  const today = localDayKey(new Date());
  const yesterday = localDayKey(new Date(Date.now() - 86_400_000));
  const groups = new Map<string, T[]>();
  for (const item of [...items].sort((a, b) => b.created_at.localeCompare(a.created_at))) {
    const day = localDayKey(item.created_at);
    groups.set(day, [...(groups.get(day) ?? []), item]);
  }
  return [...groups].map(([day, dayItems]) => ({
    key: day,
    label:
      day === today
        ? messages.overview.today
        : day === yesterday
          ? messages.overview.yesterday
          : formatShortDate(day, locale),
    items: dayItems,
  }));
}
