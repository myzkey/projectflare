import { describe, expect, it } from "vitest";
import {
  dateOf,
  dayNumber,
  fitScale,
  headerRows,
  visibleRange,
  weekendSpans,
} from "../packages/ui/src/gantt/gantt-scale";

const iso = (day: number) => dateOf(day).toISOString().slice(0, 10);

describe("gantt scale", () => {
  it("reads dates without time-zone drift", () => {
    expect(iso(dayNumber("2026-06-18"))).toBe("2026-06-18");
  });

  it("pads the day range around tasks and today", () => {
    const range = visibleRange([dayNumber("2026-06-10"), dayNumber("2026-06-20")], dayNumber("2026-06-15"), "day");
    expect(iso(range.start)).toBe("2026-06-07");
    expect(iso(range.end)).toBe("2026-06-30");
    expect(range.length).toBe(24);
  });

  it("snaps week ranges to Monday through Sunday", () => {
    const range = visibleRange([dayNumber("2026-06-10")], dayNumber("2026-06-10"), "week");
    expect(dateOf(range.start).getUTCDay()).toBe(1);
    expect(dateOf(range.end).getUTCDay()).toBe(0);
  });

  it("snaps month ranges to whole months", () => {
    const range = visibleRange([dayNumber("2026-06-10")], dayNumber("2026-06-10"), "month");
    expect(iso(range.start)).toBe("2026-05-01");
    expect(iso(range.end)).toBe("2026-07-31");
  });

  it("stretches a short range to fill the chart's width, in whole units", () => {
    const today = dayNumber("2026-06-10");
    // 400 days asked for: the range runs on past what the work needs, to the end of a month.
    const range = visibleRange([today], today, "month", 400);
    expect(iso(range.start)).toBe("2026-05-01");
    expect(range.length).toBeGreaterThanOrEqual(400);
    expect(iso(range.end)).toBe("2027-06-30");
    // A range already long enough is left as it is.
    expect(visibleRange([today], today, "month", 10)).toEqual(visibleRange([today], today, "month"));
  });

  it("labels days, marks weekends and groups them by month", () => {
    const start = dayNumber("2026-06-29");
    const rows = headerRows(start, 4, "day", "en");
    expect(rows.bottom.map((segment) => segment.label)).toEqual(["29", "30", "1", "2"]);
    expect(rows.top.map((segment) => segment.span)).toEqual([2, 2]);
    const saturday = headerRows(dayNumber("2026-06-27"), 1, "day", "en").bottom[0];
    expect(saturday.weekend).toBe(true);
  });

  it("falls back to English for locales Intl does not know", () => {
    expect(() => headerRows(dayNumber("2026-06-01"), 3, "week", "pseudo")).not.toThrow();
  });

  it("fits the finest scale that shows every task and today", () => {
    const today = dayNumber("2026-12-22");
    const days = [dayNumber("2026-12-01"), dayNumber("2027-01-20")];
    expect(fitScale(days, today, 4000)).toBe("day");
    expect(fitScale(days, today, 1300)).toBe("week");
    expect(fitScale(days, today, 1000)).toBe("month");
    expect(fitScale([dayNumber("2026-01-01"), dayNumber("2027-06-30")], today, 1000)).toBe("month");
    expect(fitScale([dayNumber("2020-01-01")], today, 100)).toBe("month");
  });

  it("gives month labels a short form for narrow segments", () => {
    const rows = headerRows(dayNumber("2026-12-30"), 4, "day", "en");
    expect(rows.top.map((segment) => segment.shortLabel)).toEqual(["Dec", "Jan"]);
    expect(rows.top[0].label).toContain("2026");
  });
});

describe("gantt weekends", () => {
  it("finds runs of Saturdays and Sundays in the range", () => {
    // 2026-12-21 is a Monday.
    expect(weekendSpans(dayNumber("2026-12-21"), 14)).toEqual([
      { offset: 5, length: 2 },
      { offset: 12, length: 2 },
    ]);
    expect(weekendSpans(dayNumber("2026-12-27"), 2)).toEqual([{ offset: 0, length: 1 }]);
  });
});
