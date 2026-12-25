import { describe, expect, it } from "vitest";
import { reportMarkdown } from "../apps/web/src/features/project-report/model/report-markdown";
import {
  dayKey,
  lastDay,
  nextPeriod,
  reportPeriod,
  shiftedQuery,
  splitByDue,
} from "../apps/web/src/features/project-report/model/report-period";
import type { ProjectReport } from "../apps/web/src/shared/api";

const today = new Date(2026, 11, 25); // Friday, local time
const keys = (period: { start: Date; end: Date }) => [dayKey(period.start), dayKey(lastDay(period as never))];

describe("report periods", () => {
  it("covers the day, the week from Monday or the month of a date, in local days", () => {
    expect(keys(reportPeriod({ kind: "week", date: null, from: null, to: null }, today))).toEqual([
      "2026-12-21",
      "2026-12-27",
    ]);
    expect(keys(reportPeriod({ kind: "day", date: "2026-12-01", from: null, to: null }, today))).toEqual([
      "2026-12-01",
      "2026-12-01",
    ]);
    expect(keys(reportPeriod({ kind: "month", date: "2026-02-14", from: null, to: null }, today))).toEqual([
      "2026-02-01",
      "2026-02-28",
    ]);
    // The bounds are local midnights, sent as UTC times.
    const week = reportPeriod({ kind: "week", date: null, from: null, to: null }, today);
    expect(week.start.getHours()).toBe(0);
    expect(week.end.getTime() - week.start.getTime()).toBeGreaterThanOrEqual(7 * 86_400_000 - 3_600_000);
  });

  it("takes chosen days up to 365, and falls back to a week otherwise", () => {
    expect(keys(reportPeriod({ kind: "custom", date: null, from: "2026-01-01", to: "2026-12-31" }, today))).toEqual([
      "2026-01-01",
      "2026-12-31",
    ]);
    const long = reportPeriod({ kind: "custom", date: null, from: "2025-01-01", to: "2026-12-31" }, today);
    expect(long.kind).toBe("week");
    expect(reportPeriod({ kind: "custom", date: null, from: "2026-12-10", to: "2026-12-01" }, today).kind).toBe("week");
  });

  it("moves by its own length, and knows the next period", () => {
    const month = reportPeriod({ kind: "month", date: "2026-01-31", from: null, to: null }, today);
    expect(shiftedQuery(month, 1)).toEqual({ date: "2026-02-01", from: null, to: null });
    const custom = reportPeriod({ kind: "custom", date: null, from: "2026-12-01", to: "2026-12-10" }, today);
    expect(shiftedQuery(custom, -1)).toEqual({ date: null, from: "2026-11-21", to: "2026-11-30" });
    expect(keys(nextPeriod(custom))).toEqual(["2026-12-11", "2026-12-20"]);
    expect(keys(nextPeriod(month))).toEqual(["2026-02-01", "2026-02-28"]);
  });

  it("splits open tasks into overdue at the end and due in the next period", () => {
    const week = reportPeriod({ kind: "week", date: null, from: null, to: null }, today);
    const tasks = ["2026-12-20", "2026-12-27", "2026-12-28", "2027-01-03", "2027-01-04"].map((due_on) => ({ due_on }));
    const split = splitByDue(tasks, week);
    expect(split.overdue.map((task) => task.due_on)).toEqual(["2026-12-20", "2026-12-27"]);
    expect(split.upcoming.map((task) => task.due_on)).toEqual(["2026-12-28", "2027-01-03"]);
  });
});

describe("report Markdown", () => {
  it("writes the same numbers and lists as the page, escaping titles", () => {
    const task = (id: string, title: string, due_on: string | null = null) => ({
      id,
      task_key: `PF-${id}`,
      title,
      status: "todo",
      assignee_name: id === "1" ? "Aiko" : null,
      due_on,
    });
    const report: ProjectReport = {
      from: "",
      to: "",
      created: [task("1", "New")],
      completed: [{ ...task("2", "Fix *the* bug"), status: "done", completed_at: "2026-12-22T00:00:00Z" }],
      transitions: [{ status: "done", count: 2 }],
      open_with_due_date: [],
      flow: { completed_count: 1, median_lead_time_hours: 48, median_cycle_time_hours: null, rework_count: 0 },
    };
    const markdown = reportMarkdown(
      report,
      { overdue: [task("3", "Late", "2026-12-20")], upcoming: [] },
      {
        heading: "Report",
        period: "Dec 21 – Dec 27",
        summary: "Summary",
        created: "New",
        completed: "Completed",
        overdue: "Overdue",
        rework: "Rework",
        leadTime: "Lead",
        cycleTime: "Cycle",
        completedTasks: "Completed tasks",
        overdueTasks: "Overdue tasks",
        upcomingTasks: "Next",
        transitions: "Moves",
        none: "None",
        status: (id) => (id === "done" ? "Done" : id),
        duration: (hours) => (hours === null ? "—" : `${hours / 24} days`),
        day: (value) => value,
        due: (date) => `due ${date}`,
      },
    );
    expect(markdown).toBe(
      [
        "# Report",
        "",
        "Dec 21 – Dec 27",
        "",
        "## Summary",
        "",
        "- New: 1",
        "- Completed: 1",
        "- Overdue: 1",
        "- Rework: 0",
        "- Lead: 2 days",
        "- Cycle: —",
        "",
        "## Completed tasks",
        "",
        "- PF-2 Fix \\*the\\* bug",
        "",
        "## Overdue tasks",
        "",
        "- PF-3 Late — due 2026-12-20",
        "",
        "## Next",
        "",
        "None",
        "",
        "## Moves",
        "",
        "- Done: 2",
        "",
      ].join("\n"),
    );
  });
});
