import { describe, expect, it } from "vitest";
import { dateOf, dayNumber, headerRows, visibleRange } from "../packages/ui/src/gantt/gantt-scale";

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
});
