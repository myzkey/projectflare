import type { ReactNode } from "react";
import { cn } from "../lib/cn";

/** One thing on a day: a task, with how it should stand out (overdue red, due soon orange, done muted). */
export type CalendarItem = {
  id: string;
  label: string;
  tone?: "default" | "warning" | "danger" | "muted";
  /** Shown before the label, e.g. a category's swatch. */
  leading?: ReactNode;
};

const addDays = (date: Date, days: number) => new Date(date.getFullYear(), date.getMonth(), date.getDate() + days);
const iso = (date: Date) =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;

/** The Sunday that starts the week of a day (weeks start on Sunday, as in the date picker). */
export function calendarWeekStart(date: Date) {
  return addDays(date, -date.getDay());
}

/** The days a month's grid shows: from the Sunday before its first day, 5 or 6 whole weeks. */
export function calendarMonthDays(year: number, month: number) {
  const first = calendarWeekStart(new Date(year, month, 1));
  const days = Array.from({ length: 42 }, (_, index) => addDays(first, index));
  return days[35]?.getMonth() === month ? days : days.slice(0, 35);
}

const toneClass: Record<NonNullable<CalendarItem["tone"]>, string> = {
  default: "text-fg",
  warning: "text-hold",
  danger: "text-danger",
  muted: "text-fg-subtle line-through",
};

/**
 * A month (5 or 6 weeks) or one week of days, each with its items. A day shows up to `maxPerDay` of them and then
 * "N more", which opens the day; the day's number opens it too. Days of another month are dimmed.
 */
export function CalendarGrid(props: {
  /** The grid's accessible name, e.g. "December 2026". */
  label: string;
  locale: string;
  days: Date[];
  /** The month whose days are not dimmed (0–11); left out in a week. */
  month?: number;
  today: Date;
  items: ReadonlyMap<string, CalendarItem[]>;
  maxPerDay: number;
  moreLabel(count: number): string;
  /** The day's accessible name for its button, e.g. "Open Tuesday, December 22". */
  dayLabel(date: Date, count: number): string;
  selectedId?: string | null;
  onOpenItem(id: string): void;
  onOpenDay(day: string): void;
}) {
  const weekdays = props.days
    .slice(0, 7)
    .map((date) => new Intl.DateTimeFormat(props.locale, { weekday: "short" }).format(date));
  const weeks = Array.from({ length: Math.ceil(props.days.length / 7) }, (_, week) =>
    props.days.slice(week * 7, week * 7 + 7),
  );
  const today = iso(props.today);
  const tall = weeks.length === 1;

  return (
    <table aria-label={props.label} className="w-full table-fixed border-collapse">
      <thead>
        <tr>
          {weekdays.map((day, index) => (
            // The weekdays' names can repeat in some locales: the column is the key.
            // oxlint-disable-next-line react/no-array-index-key
            <th key={index} scope="col" className="h-8 p-0 text-center text-xs font-medium text-fg-subtle">
              {day}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {weeks.map((week) => (
          <tr key={iso(week[0] as Date)}>
            {week.map((date) => {
              const key = iso(date);
              const items = props.items.get(key) ?? [];
              const shown = items.slice(0, props.maxPerDay);
              const outside = props.month !== undefined && date.getMonth() !== props.month;
              const isToday = key === today;
              return (
                <td
                  key={key}
                  aria-current={isToday ? "date" : undefined}
                  className={cn(
                    "border border-line p-1 align-top",
                    tall ? "h-80" : "h-28",
                    outside ? "bg-subtle" : "bg-surface",
                  )}
                >
                  <div className="flex min-w-0 flex-col gap-0.5">
                    <button
                      type="button"
                      aria-label={props.dayLabel(date, items.length)}
                      className={cn(
                        "inline-flex size-6 cursor-pointer items-center justify-center self-start rounded-full text-xs tabular-nums transition hover:bg-hover",
                        outside ? "text-fg-subtle" : "text-fg-muted",
                        isToday && "bg-accent font-semibold text-white hover:bg-accent",
                      )}
                      onClick={() => props.onOpenDay(key)}
                    >
                      {date.getDate()}
                    </button>
                    {shown.map((item) => (
                      <button
                        key={item.id}
                        type="button"
                        title={item.label}
                        aria-pressed={props.selectedId === item.id}
                        className={cn(
                          "flex min-w-0 cursor-pointer items-center gap-1 rounded px-1 py-0.5 text-start text-xs transition hover:bg-hover [&_svg]:size-3",
                          toneClass[item.tone ?? "default"],
                          props.selectedId === item.id && "bg-selected",
                        )}
                        onClick={() => props.onOpenItem(item.id)}
                      >
                        {item.leading}
                        <span className="truncate">{item.label}</span>
                      </button>
                    ))}
                    {items.length > shown.length && (
                      <button
                        type="button"
                        className="cursor-pointer self-start rounded px-1 text-xs font-medium text-fg-muted transition hover:bg-hover hover:text-fg"
                        onClick={() => props.onOpenDay(key)}
                      >
                        {props.moreLabel(items.length - shown.length)}
                      </button>
                    )}
                  </div>
                </td>
              );
            })}
          </tr>
        ))}
      </tbody>
    </table>
  );
}
