import { ApplicationError } from "./errors";

/**
 * Recurring tasks (docs/recurring-tasks.md): the rules and their dates. Pure functions only: no clock, no I/O, and
 * no date library. A rule works on local calendar dates ("YYYY-MM-DD"); the instant a task is made is 06:00 on that
 * date in the recurrence's time zone.
 */

/** ISO weekday: 1 is Monday, 7 is Sunday. */
export type Weekday = 1 | 2 | 3 | 4 | 5 | 6 | 7;

export type RecurrenceRule =
  | { version: 1; freq: "daily"; interval: number }
  | { version: 1; freq: "weekly"; interval: number; weekdays: Weekday[] }
  | { version: 1; freq: "monthly"; interval: number; day: number }
  | { version: 1; freq: "monthly"; interval: number; week: 1 | 2 | 3 | 4 | -1; weekday: Weekday };

export type RecurrenceRunStatus = "running" | "created" | "skipped" | "missed" | "failed";
export type RecurrencePauseReason = "user" | "template_deleted";
/** Why a recurrence stops by itself: its template was deleted, and it makes no task without one. */
export const templateDeletedPauseReason: RecurrencePauseReason = "template_deleted";

export type Recurrence = {
  id: string;
  projectId: string;
  templateId: string | null;
  /** The template's name, read with the recurrence (null once the template is gone). */
  templateName?: string | null;
  assigneeUserId: string | null;
  milestoneId: string | null;
  rule: RecurrenceRule;
  timezone: string;
  startsOn: string;
  endsOn: string | null;
  dueOffsetDays: number;
  startOnOccurrence: boolean;
  skipIfOpen: boolean;
  /** When the next task is made (UTC, ISO 8601); null once the recurrence has ended. */
  nextRunAt: string | null;
  pausedAt: string | null;
  pausedReason: RecurrencePauseReason | null;
  createdByUserId: string | null;
  createdAt: string;
  updatedAt: string;
  /** The latest run, read with the list. */
  lastRun?: RecurrenceRun | null;
};

export type RecurrenceRun = {
  id: string;
  recurrenceId: string;
  occurrenceDate: string;
  status: RecurrenceRunStatus;
  taskId: string | null;
  attempts: number;
  error: string | null;
  createdAt: string;
  updatedAt: string;
};

/** The hour of the local day a task is made: the working day's start, clear of daylight-saving gaps. */
export const occurrenceHour = 6;
/** The longest gap between occurrences for each frequency (every 365 days, 52 weeks or 12 months at most). */
export const recurrenceIntervalLimits = { daily: 365, weekly: 52, monthly: 12 } as const;
/** The most days after an occurrence its task may be due. */
export const recurrenceDueOffsetMaxDays = 365;
const dayMs = 24 * 60 * 60 * 1000;
const datePattern = /^(\d{4})-(\d{2})-(\d{2})$/;

const invalid = (code = "recurrence_rule_invalid") => new ApplicationError(code, 400);

/** Days since 1970-01-01 for a valid "YYYY-MM-DD"; throws for anything else (Feb 30, "2026-1-5"). */
function dayNumber(date: string): number {
  const match = datePattern.exec(date);
  if (!match) throw invalid("recurrence_date_invalid");
  const [year, month, day] = [Number(match[1]), Number(match[2]), Number(match[3])];
  const time = Date.UTC(year, month - 1, day);
  if (fromDayNumber(time / dayMs) !== date) throw invalid("recurrence_date_invalid");
  return time / dayMs;
}

function fromDayNumber(days: number): string {
  return new Date(days * dayMs).toISOString().slice(0, 10);
}

export function checkLocalDate(value: unknown, code = "recurrence_date_invalid"): string {
  if (typeof value !== "string") throw invalid(code);
  try {
    dayNumber(value);
  } catch {
    throw invalid(code);
  }
  return value;
}

export function addDays(date: string, days: number): string {
  return fromDayNumber(dayNumber(date) + days);
}

/** ISO weekday of a date. */
export function weekdayOf(date: string): Weekday {
  return (((new Date(dayNumber(date) * dayMs).getUTCDay() + 6) % 7) + 1) as Weekday;
}

const monthIndex = (date: string) => Number(date.slice(0, 4)) * 12 + Number(date.slice(5, 7)) - 1;
const daysInMonth = (index: number) => new Date(Date.UTC(Math.floor(index / 12), (index % 12) + 1, 0)).getUTCDate();
const dateOf = (index: number, day: number) =>
  `${String(Math.floor(index / 12)).padStart(4, "0")}-${String((index % 12) + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`;

/** The date of a monthly rule in a month (by its index), or null when there is none. */
function monthlyDate(rule: Extract<RecurrenceRule, { freq: "monthly" }>, index: number): string {
  const last = daysInMonth(index);
  if ("day" in rule) return dateOf(index, Math.min(rule.day, last));
  const firstWeekday = weekdayOf(dateOf(index, 1));
  const first = 1 + ((rule.weekday - firstWeekday + 7) % 7);
  if (rule.week !== -1) return dateOf(index, first + (rule.week - 1) * 7);
  return dateOf(index, first + Math.floor((last - first) / 7) * 7);
}

/** Checks a rule (an object, or its JSON as stored) and returns it in its stored shape, with `version: 1`. */
export function checkRecurrenceRule(value: unknown): RecurrenceRule {
  let input = value;
  if (typeof input === "string") {
    try {
      input = JSON.parse(input);
    } catch {
      throw invalid();
    }
  }
  if (!input || typeof input !== "object") throw invalid();
  const rule = input as Record<string, unknown>;
  if (rule.version !== undefined && rule.version !== 1) throw invalid();
  const freq = rule.freq;
  if (freq !== "daily" && freq !== "weekly" && freq !== "monthly") throw invalid();
  const interval = rule.interval ?? 1;
  if (
    !Number.isInteger(interval) ||
    (interval as number) < 1 ||
    (interval as number) > recurrenceIntervalLimits[freq]
  ) {
    throw invalid("recurrence_interval_invalid");
  }
  const isWeekday = (day: unknown): day is Weekday =>
    Number.isInteger(day) && (day as number) >= 1 && (day as number) <= 7;
  if (freq === "daily") return { version: 1, freq, interval: interval as number };
  if (freq === "weekly") {
    const weekdays = Array.isArray(rule.weekdays) ? rule.weekdays : [];
    if (!weekdays.length || !weekdays.every(isWeekday)) throw invalid("recurrence_weekdays_invalid");
    return { version: 1, freq, interval: interval as number, weekdays: [...new Set(weekdays)].sort() };
  }
  if (rule.day !== undefined) {
    if (!Number.isInteger(rule.day) || (rule.day as number) < 1 || (rule.day as number) > 31) {
      throw invalid("recurrence_day_invalid");
    }
    return { version: 1, freq, interval: interval as number, day: rule.day as number };
  }
  const week = rule.week;
  if (week !== 1 && week !== 2 && week !== 3 && week !== 4 && week !== -1) throw invalid("recurrence_week_invalid");
  if (!isWeekday(rule.weekday)) throw invalid("recurrence_weekdays_invalid");
  return { version: 1, freq, interval: interval as number, week, weekday: rule.weekday };
}

/**
 * The first date of the rule after `afterDate` (not on it), on or after `startsOn` and, with `endsOn`, not past
 * it; null when there is none. Weekly intervals count from the Monday of `startsOn`'s week, monthly intervals
 * from `startsOn`'s month.
 */
export function nextOccurrence(
  rule: RecurrenceRule,
  startsOn: string,
  afterDate: string,
  endsOn: string | null = null,
): string | null {
  const start = dayNumber(startsOn);
  const from = Math.max(start, dayNumber(afterDate) + 1);
  let found: number | null = null;
  if (rule.freq === "daily") {
    const offset = (from - start) % rule.interval;
    found = offset ? from + rule.interval - offset : from;
  } else if (rule.freq === "weekly") {
    const startMonday = start - (weekdayOf(startsOn) - 1);
    for (let day = from; day < from + 7 * rule.interval + 7 && found === null; day++) {
      const weeks = Math.floor((day - startMonday) / 7);
      const weekday = (((new Date(day * dayMs).getUTCDay() + 6) % 7) + 1) as Weekday;
      if (weeks % rule.interval === 0 && rule.weekdays.includes(weekday)) found = day;
    }
  } else {
    const startMonth = monthIndex(startsOn);
    const firstMonth = monthIndex(fromDayNumber(from));
    for (let index = firstMonth; index <= firstMonth + rule.interval * 2 && found === null; index++) {
      if ((index - startMonth) % rule.interval !== 0) continue;
      const day = dayNumber(monthlyDate(rule, index));
      if (day >= from) found = day;
    }
  }
  if (found === null) return null;
  if (endsOn && found > dayNumber(endsOn)) return null;
  return fromDayNumber(found);
}

/** The rule's dates from `fromDate` to `toDate`, both included (at most `limit` of them). */
export function occurrencesBetween(
  rule: RecurrenceRule,
  startsOn: string,
  fromDate: string,
  toDate: string,
  endsOn: string | null = null,
  limit = 1000,
): string[] {
  const dates: string[] = [];
  let date = nextOccurrence(rule, startsOn, addDays(fromDate, -1), endsOn);
  while (date && date <= toDate && dates.length < limit) {
    dates.push(date);
    date = nextOccurrence(rule, startsOn, date, endsOn);
  }
  return dates;
}

const formatters = new Map<string, Intl.DateTimeFormat>();
function partsIn(instant: number, timezone: string) {
  let format = formatters.get(timezone);
  if (!format) {
    format = new Intl.DateTimeFormat("en-US", {
      timeZone: timezone,
      hourCycle: "h23",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    });
    formatters.set(timezone, format);
  }
  const parts = Object.fromEntries(format.formatToParts(new Date(instant)).map((part) => [part.type, part.value]));
  return {
    date: `${parts.year}-${parts.month}-${parts.day}`,
    asUtc: Date.UTC(
      Number(parts.year),
      Number(parts.month) - 1,
      Number(parts.day),
      Number(parts.hour),
      Number(parts.minute),
      Number(parts.second),
    ),
  };
}

/** An IANA time zone this runtime knows ("Asia/Tokyo"). */
export function checkTimeZone(value: unknown): string {
  if (typeof value !== "string" || !value || value.length > 64) throw invalid("recurrence_timezone_invalid");
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: value }).format(0);
  } catch {
    throw invalid("recurrence_timezone_invalid");
  }
  return value;
}

/** The local date of an instant (ISO 8601) in a time zone. */
export function localDate(instant: string, timezone: string): string {
  return partsIn(Date.parse(instant), timezone).date;
}

/** 06:00 on a local date in a time zone, as a UTC instant (ISO 8601). */
export function occurrenceInstant(date: string, timezone: string): string {
  const wall = dayNumber(date) * dayMs + occurrenceHour * 60 * 60 * 1000;
  // The zone's offset at the guess, then again at the result (it differs only across an offset change).
  let instant = wall - (partsIn(wall, timezone).asUtc - wall);
  instant = wall - (partsIn(instant, timezone).asUtc - instant);
  return new Date(instant).toISOString();
}

/**
 * Where a recurrence stands at `now`: the latest date that is due (to make), the due dates before it (missed,
 * when the cron did not run), and the date after it, with its instant (the next run). `after` is the last date
 * already handled, if any; the dates are never before it.
 */
export function dueOccurrences(
  schedule: { rule: RecurrenceRule; startsOn: string; endsOn: string | null; timezone: string },
  now: string,
  after: string | null,
  missedLimit = 100,
): { due: string | null; missed: string[]; next: string | null; nextRunAt: string | null } {
  const today = localDate(now, schedule.timezone);
  const from = after ?? addDays(schedule.startsOn, -1);
  const due: string[] = [];
  let date = nextOccurrence(schedule.rule, schedule.startsOn, from, schedule.endsOn);
  while (date && date <= today && occurrenceInstant(date, schedule.timezone) <= now) {
    due.push(date);
    date = nextOccurrence(schedule.rule, schedule.startsOn, date, schedule.endsOn);
    // A long pause on a daily rule: only the latest dates matter.
    if (due.length > missedLimit + 1) due.shift();
  }
  return {
    due: due.at(-1) ?? null,
    missed: due.slice(0, -1),
    next: date,
    nextRunAt: date ? occurrenceInstant(date, schedule.timezone) : null,
  };
}

/** The next run from now: the first date whose 06:00 is still ahead (used on create, resume and rule changes). */
export function nextRunFrom(
  schedule: { rule: RecurrenceRule; startsOn: string; endsOn: string | null; timezone: string },
  now: string,
): string | null {
  let date = nextOccurrence(
    schedule.rule,
    schedule.startsOn,
    addDays(localDate(now, schedule.timezone), -1),
    schedule.endsOn,
  );
  while (date && occurrenceInstant(date, schedule.timezone) <= now) {
    date = nextOccurrence(schedule.rule, schedule.startsOn, date, schedule.endsOn);
  }
  return date ? occurrenceInstant(date, schedule.timezone) : null;
}

/** The next `count` dates from now, for a preview (the same calculation as the next run). */
export function upcomingOccurrences(
  schedule: { rule: RecurrenceRule; startsOn: string; endsOn: string | null; timezone: string },
  now: string,
  count = 5,
): string[] {
  const first = nextRunFrom(schedule, now);
  if (!first) return [];
  const dates = [localDate(first, schedule.timezone)];
  while (dates.length < count) {
    const next = nextOccurrence(schedule.rule, schedule.startsOn, dates.at(-1) as string, schedule.endsOn);
    if (!next) break;
    dates.push(next);
  }
  return dates;
}
