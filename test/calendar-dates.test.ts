import { describe, expect, it } from "vitest";
import { calendarMonthDays } from "../packages/ui/src/calendar-grid/calendar-grid";
import {
  calendarDayOf,
  dayKey,
  parseMonth,
  parseWeek,
  shiftMonth,
  tasksByDay,
} from "../apps/web/src/pages/tasks/model/calendar-dates";
import type { Task } from "../apps/web/src/shared/api";

const task = (id: string, due_on: string | null, starts_on: string | null) => ({ id, due_on, starts_on }) as Task;

describe("calendar dates", () => {
  it("puts a task on its due date, or its start date without one, and leaves out undated ones", () => {
    expect(calendarDayOf(task("a", "2026-12-24", "2026-12-01"))).toBe("2026-12-24");
    expect(calendarDayOf(task("b", null, "2026-12-01T00:00:00Z"))).toBe("2026-12-01");
    expect(calendarDayOf(task("c", null, null))).toBeNull();
    const days = tasksByDay([task("a", "2026-12-24", null), task("b", "2026-12-24", null), task("c", null, null)]);
    expect([...days].map(([day, tasks]) => [day, tasks.map((item) => item.id)])).toEqual([["2026-12-24", ["a", "b"]]]);
  });

  it("shows whole weeks from Sunday: 5 or 6 of them", () => {
    const december = calendarMonthDays(2026, 11);
    expect(dayKey(december[0]!)).toBe("2026-11-29");
    expect(december).toHaveLength(35);
    // May 2026 starts on a Friday and has 31 days: six weeks.
    expect(calendarMonthDays(2026, 4)).toHaveLength(42);
  });

  it("reads ?month= and ?week= and ignores what is not a date", () => {
    expect(dayKey(parseMonth("2026-12")!)).toBe("2026-12-01");
    expect(parseMonth("2026-13")).toBeNull();
    expect(parseMonth("soon")).toBeNull();
    // Any day of the week stands for the Sunday that starts it.
    expect(dayKey(parseWeek("2026-12-24")!)).toBe("2026-12-20");
    expect(parseWeek("2026-12")).toBeNull();
    expect(dayKey(shiftMonth(new Date(2026, 11, 1), 1))).toBe("2027-01-01");
  });
});
