import { afterEach, describe, expect, it } from "vitest";
import { dueGroupOf } from "../apps/web/src/entities/task/model/due-groups";
import { createTaskClassifier } from "../apps/web/src/entities/task/model/task-filters";
import type { Task, TaskStatusDefinition } from "../packages/admin/src/types";
import { isOverdueCandidate } from "../packages/core/src/domain/automation";
import { isOverdue } from "../packages/core/src/domain/task";

// "Overdue" is one rule (core `isOverdue`): an open task due on a calendar day before today's. The web app's task
// lists (task-filters) and the person's to-do list (due-groups) both ask it with the person's own calendar day.
const open = { isDone: false, isArchived: false };

describe("isOverdue", () => {
  it("is an open task due before today, compared as calendar days", () => {
    expect(isOverdue("2026-12-28", "2026-12-29", open)).toBe(true);
    expect(isOverdue("2026-12-29", "2026-12-29", open)).toBe(false);
    expect(isOverdue("2026-12-30", "2026-12-29", open)).toBe(false);
    expect(isOverdue(null, "2026-12-29", open)).toBe(false);
    expect(isOverdue("2026-12-28", "2026-12-29", { isDone: true, isArchived: false })).toBe(false);
    expect(isOverdue("2026-12-28", "2026-12-29", { isDone: false, isArchived: true })).toBe(false);
    // A status the project deleted is open.
    expect(isOverdue("2026-12-28", "2026-12-29", null)).toBe(true);
  });

  it("is the rule the overdue scan takes its tasks by", () => {
    const task = { dueOn: "2026-12-28", updatedAt: "2026-12-01T00:00:00Z", status: open };
    expect(isOverdueCandidate(task, null, "2026-12-29")).toBe(true);
    expect(isOverdueCandidate({ ...task, dueOn: "2026-12-29" }, null, "2026-12-29")).toBe(false);
    expect(isOverdueCandidate({ ...task, status: { isDone: true, isArchived: false } }, null, "2026-12-29")).toBe(
      false,
    );
  });
});

describe("overdue in the web app, in any time zone", () => {
  const zone = process.env.TZ;
  afterEach(() => {
    process.env.TZ = zone;
  });
  const statuses = [{ id: "todo", name: "Todo", is_done: 0, is_archived: 0 }] as TaskStatusDefinition[];
  const task = (due_on: string) =>
    ({ id: "t1", status: "todo", status_is_done: 0, status_is_archived: 0, due_on }) as Task;
  const pad = (value: number) => String(value).padStart(2, "0");

  // Zones at both ends of the clock, with half-hour offsets, and with daylight saving that starts at midnight
  // (Santiago, Havana, Beirut), where a local midnight can be missing.
  const zones = [
    "UTC",
    "Asia/Tokyo",
    "Pacific/Kiritimati",
    "Pacific/Pago_Pago",
    "America/New_York",
    "America/Santiago",
    "America/Havana",
    "Asia/Beirut",
    "Australia/Lord_Howe",
    "Asia/Kathmandu",
  ];

  it.each(zones)("the task lists, the to-do list and core agree in %s", (name) => {
    process.env.TZ = name;
    const disagreements: string[] = [];
    // Every 5 hours 17 minutes over two years: each hour of the day, on both sides of every DST change.
    for (let at = Date.UTC(2026, 0, 1); at < Date.UTC(2028, 0, 1); at += (5 * 60 + 17) * 60_000) {
      const now = new Date(at);
      const today = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
      const { dueState } = createTaskClassifier(statuses, now);
      for (const offset of [-1, 0, 1]) {
        const due = new Date(Date.parse(`${today}T12:00:00Z`) + offset * 86_400_000).toISOString().slice(0, 10);
        const lists = dueState(task(due)) === "overdue";
        const toDo = dueGroupOf(task(due), now) === "overdue";
        const core = isOverdue(due, today, open);
        if (lists !== core || toDo !== core) disagreements.push(`${now.toISOString()} due ${due}`);
      }
    }
    expect(disagreements).toEqual([]);
  });

  it("counts due soon in calendar days across a daylight-saving change", () => {
    // New York falls back on 2026-11-01, so its 2026-10-29 to 2026-11-02 is 97 hours, not 96. Four days ahead is
    // still due soon.
    process.env.TZ = "America/New_York";
    const { dueState } = createTaskClassifier(statuses, new Date(2026, 9, 29, 9));
    expect(["2026-11-02", "2026-11-03"].map((due) => dueState(task(due)))).toEqual(["soon", "normal"]);
  });
});
