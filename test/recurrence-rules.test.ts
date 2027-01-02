import { describe, expect, it } from "vitest";
import {
  checkRecurrenceRule,
  dueOccurrences,
  localDate,
  nextOccurrence,
  nextRunFrom,
  occurrenceInstant,
  occurrencesBetween,
  upcomingOccurrences,
  type RecurrenceRule,
} from "../packages/core/src/domain/recurrence";

const rule = (value: unknown) => checkRecurrenceRule(value);

describe("recurrence rules", () => {
  it("checks a rule's shape and limits", () => {
    expect(rule({ freq: "weekly", weekdays: [4, 1, 1] })).toEqual({
      version: 1,
      freq: "weekly",
      interval: 1,
      weekdays: [1, 4],
    });
    expect(rule('{"version":1,"freq":"monthly","interval":2,"week":-1,"weekday":5}')).toMatchObject({ week: -1 });
    for (const [bad, code] of [
      [null, "recurrence_rule_invalid"],
      ["{", "recurrence_rule_invalid"],
      [5, "recurrence_rule_invalid"],
      [{ freq: "yearly" }, "recurrence_rule_invalid"],
      [{ freq: "daily", version: 2 }, "recurrence_rule_invalid"],
      [{ freq: "daily", interval: 0 }, "recurrence_interval_invalid"],
      [{ freq: "daily", interval: 1.5 }, "recurrence_interval_invalid"],
      [{ freq: "monthly", interval: 13, day: 1 }, "recurrence_interval_invalid"],
      [{ freq: "weekly" }, "recurrence_weekdays_invalid"],
      [{ freq: "weekly", weekdays: [] }, "recurrence_weekdays_invalid"],
      [{ freq: "weekly", weekdays: [8] }, "recurrence_weekdays_invalid"],
      [{ freq: "weekly", weekdays: [1, 0] }, "recurrence_weekdays_invalid"],
      [{ freq: "monthly", day: 32 }, "recurrence_day_invalid"],
      [{ freq: "monthly", day: 0 }, "recurrence_day_invalid"],
      [{ freq: "monthly" }, "recurrence_week_invalid"],
      [{ freq: "monthly", week: 5, weekday: 1 }, "recurrence_week_invalid"],
      [{ freq: "monthly", week: 0, weekday: 1 }, "recurrence_week_invalid"],
      [{ freq: "monthly", week: 1 }, "recurrence_weekdays_invalid"],
      [{ freq: "monthly", week: -1, weekday: 8 }, "recurrence_weekdays_invalid"],
    ] as const) {
      let refusal: unknown;
      try {
        rule(bad);
      } catch (error) {
        refusal = error;
      }
      expect(refusal, JSON.stringify(bad)).toMatchObject({ code, status: 400 });
    }
  });

  it("puts day 31 on the last day of shorter months, in leap and common years", () => {
    const monthly = rule({ freq: "monthly", day: 31 });
    expect(occurrencesBetween(monthly, "2028-01-31", "2028-01-01", "2028-05-31")).toEqual([
      "2028-01-31",
      "2028-02-29",
      "2028-03-31",
      "2028-04-30",
      "2028-05-31",
    ]);
    expect(occurrencesBetween(monthly, "2027-01-31", "2027-01-01", "2027-12-31")).toEqual([
      "2027-01-31",
      "2027-02-28",
      "2027-03-31",
      "2027-04-30",
      "2027-05-31",
      "2027-06-30",
      "2027-07-31",
      "2027-08-31",
      "2027-09-30",
      "2027-10-31",
      "2027-11-30",
      "2027-12-31",
    ]);
  });

  it("finds the last Friday and the 2nd Tuesday in months that start on each weekday", () => {
    const lastFriday = rule({ freq: "monthly", week: -1, weekday: 5 });
    // 2026: months start on Thu, Sun, Sun, Wed, Fri, Mon, Wed, Sat, Tue, Thu, Sun, Tue.
    expect(occurrencesBetween(lastFriday, "2026-01-01", "2026-01-01", "2026-12-31")).toEqual([
      "2026-01-30",
      "2026-02-27",
      "2026-03-27",
      "2026-04-24",
      "2026-05-29",
      "2026-06-26",
      "2026-07-31",
      "2026-08-28",
      "2026-09-25",
      "2026-10-30",
      "2026-11-27",
      "2026-12-25",
    ]);
    const secondTuesday = rule({ freq: "monthly", week: 2, weekday: 2 });
    expect(occurrencesBetween(secondTuesday, "2026-01-01", "2026-01-01", "2026-06-30")).toEqual([
      "2026-01-13",
      "2026-02-10",
      "2026-03-10",
      "2026-04-14",
      "2026-05-12",
      "2026-06-09",
    ]);
  });

  it("counts every other week from the Monday of the start, across a year boundary", () => {
    const biweekly = rule({ freq: "weekly", interval: 2, weekdays: [1, 4] });
    // Starts on a Wednesday: that week's Thursday counts, its Monday is before the start.
    expect(occurrencesBetween(biweekly, "2026-12-16", "2026-12-01", "2027-01-31")).toEqual([
      "2026-12-17",
      "2026-12-28",
      "2026-12-31",
      "2027-01-11",
      "2027-01-14",
      "2027-01-25",
      "2027-01-28",
    ]);
  });

  it("runs every N days and every N months from the start, and stops after the end", () => {
    expect(occurrencesBetween(rule({ freq: "daily", interval: 3 }), "2026-01-01", "2026-01-05", "2026-01-15")).toEqual([
      "2026-01-07",
      "2026-01-10",
      "2026-01-13",
    ]);
    const quarterly = rule({ freq: "monthly", interval: 3, day: 15 });
    expect(occurrencesBetween(quarterly, "2026-02-01", "2026-01-01", "2026-12-31", "2026-08-15")).toEqual([
      "2026-02-15",
      "2026-05-15",
      "2026-08-15",
    ]);
    expect(nextOccurrence(quarterly, "2026-02-01", "2026-08-15", "2026-08-15")).toBeNull();
  });
});

describe("recurrence time zones", () => {
  it("makes tasks at 06:00 local time across daylight-saving changes", () => {
    // New York: UTC-5 in winter, UTC-4 from 2026-03-08 to 2026-11-01.
    expect(occurrenceInstant("2026-03-07", "America/New_York")).toBe("2026-03-07T11:00:00.000Z");
    expect(occurrenceInstant("2026-03-08", "America/New_York")).toBe("2026-03-08T10:00:00.000Z");
    expect(occurrenceInstant("2026-11-01", "America/New_York")).toBe("2026-11-01T11:00:00.000Z");
    // Berlin: UTC+1 in winter, UTC+2 from 2026-03-29 to 2026-10-25.
    expect(occurrenceInstant("2026-03-28", "Europe/Berlin")).toBe("2026-03-28T05:00:00.000Z");
    expect(occurrenceInstant("2026-03-29", "Europe/Berlin")).toBe("2026-03-29T04:00:00.000Z");
    expect(occurrenceInstant("2026-10-25", "Europe/Berlin")).toBe("2026-10-25T05:00:00.000Z");
    expect(occurrenceInstant("2026-06-01", "Asia/Tokyo")).toBe("2026-05-31T21:00:00.000Z");
  });

  it("keeps the local date where it is a day ahead of UTC", () => {
    expect(occurrenceInstant("2026-07-01", "Pacific/Auckland")).toBe("2026-06-30T18:00:00.000Z");
    expect(localDate("2026-06-30T18:00:00.000Z", "Pacific/Auckland")).toBe("2026-07-01");
    expect(occurrenceInstant("2026-07-01", "Pacific/Kiritimati")).toBe("2026-06-30T16:00:00.000Z");
    expect(localDate("2026-06-30T16:00:00.000Z", "Pacific/Kiritimati")).toBe("2026-07-01");
  });

  it("schedules the next run from now and previews the same dates", () => {
    const schedule = {
      rule: rule({ freq: "weekly", weekdays: [1] }) as RecurrenceRule,
      startsOn: "2026-01-01",
      endsOn: null,
      timezone: "Pacific/Auckland",
    };
    // Monday 2026-07-06 05:00 in Auckland: that day's 06:00 is still ahead.
    expect(nextRunFrom(schedule, "2026-07-05T17:00:00.000Z")).toBe("2026-07-05T18:00:00.000Z");
    // 07:00 there: the next Monday.
    expect(nextRunFrom(schedule, "2026-07-05T19:00:00.000Z")).toBe("2026-07-12T18:00:00.000Z");
    expect(upcomingOccurrences(schedule, "2026-07-05T19:00:00.000Z", 3)).toEqual([
      "2026-07-13",
      "2026-07-20",
      "2026-07-27",
    ]);
  });

  it("finds only the latest due date after a gap, and the ones before it as missed", () => {
    const schedule = {
      rule: rule({ freq: "daily" }),
      startsOn: "2026-01-01",
      endsOn: null,
      timezone: "Asia/Tokyo",
    };
    // Handled up to Jan 3; now is Jan 6 at 10:00 in Tokyo.
    expect(dueOccurrences(schedule, "2026-01-06T01:00:00.000Z", "2026-01-03")).toEqual({
      due: "2026-01-06",
      missed: ["2026-01-04", "2026-01-05"],
      next: "2026-01-07",
      nextRunAt: "2026-01-06T21:00:00.000Z",
    });
    // Before 06:00 on Jan 6: Jan 6 is not due yet.
    expect(dueOccurrences(schedule, "2026-01-05T20:00:00.000Z", "2026-01-05").due).toBeNull();
  });
});

describe("recurrence preview and words in the settings", () => {
  it("previews the dates the server schedules, and says the rule in each language", async () => {
    const { previewOccurrences, describeRule } =
      await import("../apps/web/src/features/manage-recurrences/model/rules");
    const schedule = {
      rule: rule({ freq: "monthly", day: 31 }),
      startsOn: "2027-01-01",
      endsOn: null,
      timezone: "Europe/Berlin",
    };
    const now = "2027-01-15T12:00:00.000Z";
    const preview = previewOccurrences(schedule, 5, now);
    expect(preview).toEqual(["2027-01-31", "2027-02-28", "2027-03-31", "2027-04-30", "2027-05-31"]);
    expect(occurrenceInstant(preview[0]!, "Europe/Berlin")).toBe(nextRunFrom(schedule, now));

    const words = (value: unknown, locale: string, strings: Record<string, string>) =>
      describeRule(
        rule(value) as never,
        (key, values = {}) =>
          (strings[key] ?? key).replace(/\{\{(\w+)\}\}/g, (_, name: string) => String(values[name])),
        locale,
      );
    const ja = {
      "rule.everyWeeks": "{{count}} 週間ごと {{days}}",
      "rule.separator": "・",
      "rule.monthlyWeekday": "毎月 {{nth}}{{weekday}}",
      "rule.last": "最終",
      "rule.nth": "第{{n}}",
    };
    expect(words({ freq: "weekly", interval: 2, weekdays: [1, 4] }, "ja", ja)).toBe("2 週間ごと 月・木");
    expect(words({ freq: "monthly", week: -1, weekday: 5 }, "ja", ja)).toBe("毎月 最終金曜日");
    expect(words({ freq: "monthly", week: 2, weekday: 2 }, "ja", ja)).toBe("毎月 第2火曜日");
  });
});
