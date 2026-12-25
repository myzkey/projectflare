import type { Task } from "@/shared/api";

const addDays = (date: Date, days: number) => new Date(date.getFullYear(), date.getMonth(), date.getDate() + days);

/** A local day as YYYY-MM-DD. */
export function dayKey(date: Date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

/** The day a task stands on in the calendar: its due date, or its start date when it has no due date. */
export function calendarDayOf(task: Task): string | null {
  return (task.due_on || task.starts_on || "").slice(0, 10) || null;
}

/** The tasks by the day they stand on, keeping their order; those without either date are left out. */
export function tasksByDay(tasks: Task[]): Map<string, Task[]> {
  const days = new Map<string, Task[]>();
  for (const task of tasks) {
    const day = calendarDayOf(task);
    if (!day) continue;
    days.set(day, [...(days.get(day) ?? []), task]);
  }
  return days;
}

/** "2026-12" read as the month's first day, or null when it is not a month. */
export function parseMonth(value: string | null): Date | null {
  const match = /^(\d{4})-(\d{2})$/.exec(value ?? "");
  if (!match) return null;
  const month = Number(match[2]);
  return month >= 1 && month <= 12 ? new Date(Number(match[1]), month - 1, 1) : null;
}

export function monthKey(date: Date) {
  return dayKey(date).slice(0, 7);
}

/** "2026-12-21" read as the Sunday that starts its week, or null when it is not a day. */
export function parseWeek(value: string | null): Date | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value ?? "");
  if (!match) return null;
  const date = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  return Number.isNaN(date.getTime()) ? null : weekStart(date);
}

/** The Sunday that starts a day's week (weeks start on Sunday, as in the date picker). */
export function weekStart(date: Date) {
  return addDays(date, -date.getDay());
}

export function weekDays(start: Date) {
  return Array.from({ length: 7 }, (_, index) => addDays(start, index));
}

export function shiftWeek(start: Date, weeks: number) {
  return addDays(start, weeks * 7);
}

export function shiftMonth(month: Date, months: number) {
  return new Date(month.getFullYear(), month.getMonth() + months, 1);
}
