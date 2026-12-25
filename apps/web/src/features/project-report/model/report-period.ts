/** The kinds of period a report covers: a day, a week from Monday, a month, or days chosen (at most 365). */
export const reportKinds = ["day", "week", "month", "custom"] as const;
export type ReportKind = (typeof reportKinds)[number];

/** A period in the person's own days: from `start` (midnight) up to `end` (the midnight after its last day). */
export type ReportPeriod = { kind: ReportKind; start: Date; end: Date };

export const maxCustomDays = 365;

const addDays = (date: Date, days: number) => new Date(date.getFullYear(), date.getMonth(), date.getDate() + days);

export function dayKey(date: Date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

function parseDay(value: string | null): Date | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value ?? "");
  if (!match) return null;
  const date = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  return dayKey(date) === value ? date : null;
}

/** The Monday that starts a day's week. */
const monday = (date: Date) => addDays(date, -((date.getDay() + 6) % 7));

/** The number of days in a period (a day lost or gained to a clock change still counts as one). */
export function periodDays(period: ReportPeriod) {
  return Math.round((period.end.getTime() - period.start.getTime()) / 86_400_000);
}

/**
 * The period that the URL asks for: the day, week or month that contains `?date=` (today without one), or
 * `?from=`–`?to=` (both days included) for a custom one. A custom period that is not one, or is longer than
 * 365 days, is the week that contains its start.
 */
export function reportPeriod(
  query: { kind: ReportKind; date: string | null; from: string | null; to: string | null },
  today: Date,
): ReportPeriod {
  const day = parseDay(query.date) ?? new Date(today.getFullYear(), today.getMonth(), today.getDate());
  if (query.kind === "custom") {
    const from = parseDay(query.from);
    const to = parseDay(query.to);
    if (from && to && to >= from) {
      const period: ReportPeriod = { kind: "custom", start: from, end: addDays(to, 1) };
      if (periodDays(period) <= maxCustomDays) return period;
    }
    const start = monday(from ?? day);
    return { kind: "week", start, end: addDays(start, 7) };
  }
  if (query.kind === "day") return { kind: "day", start: day, end: addDays(day, 1) };
  if (query.kind === "month") {
    const start = new Date(day.getFullYear(), day.getMonth(), 1);
    return { kind: "month", start, end: new Date(day.getFullYear(), day.getMonth() + 1, 1) };
  }
  const start = monday(day);
  return { kind: "week", start, end: addDays(start, 7) };
}

/** The query for the period before (-1) or after (1): the same kind, a custom one moved by its own length. */
export function shiftedQuery(period: ReportPeriod, step: -1 | 1) {
  if (period.kind === "custom") {
    const days = periodDays(period) * step;
    return { date: null, from: dayKey(addDays(period.start, days)), to: dayKey(addDays(period.end, days - 1)) };
  }
  const date =
    period.kind === "month"
      ? new Date(period.start.getFullYear(), period.start.getMonth() + step, 1)
      : addDays(period.start, periodDays(period) * step);
  return { date: dayKey(date), from: null, to: null };
}

/** The period of the same length right after this one, for what is due next. */
export function nextPeriod(period: ReportPeriod): ReportPeriod {
  if (period.kind === "month") {
    return {
      kind: "month",
      start: period.end,
      end: new Date(period.end.getFullYear(), period.end.getMonth() + 1, 1),
    };
  }
  return { kind: period.kind, start: period.end, end: addDays(period.end, periodDays(period)) };
}

/** The period's last day (its end is the midnight after it). */
export function lastDay(period: ReportPeriod) {
  return addDays(period.end, -1);
}

/**
 * Splits the tasks open at the end of the period: overdue then (due before the day after it) and due in the next
 * period. Both keep their order (by due date).
 */
export function splitByDue<T extends { due_on: string | null }>(tasks: T[], period: ReportPeriod) {
  const end = dayKey(period.end);
  const nextEnd = dayKey(nextPeriod(period).end);
  return {
    overdue: tasks.filter((task) => task.due_on && task.due_on.slice(0, 10) < end),
    upcoming: tasks.filter(
      (task) => task.due_on && task.due_on.slice(0, 10) >= end && task.due_on.slice(0, 10) < nextEnd,
    ),
  };
}
