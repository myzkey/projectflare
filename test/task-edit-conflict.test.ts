import { describe, expect, it } from "vitest";
import { changedTaskFields, conflictingTaskFields } from "../packages/core/src/domain/task-edit-conflict";

const opened = { title: "Write docs", priority: "low", tags: ["docs"], dueOn: null };

describe("an edit's changed fields", () => {
  it("are those whose value differs from what it opened", () => {
    expect(changedTaskFields({ ...opened, title: "Write the docs", tags: ["docs"] }, opened)).toEqual({
      title: "Write the docs",
    });
    expect(changedTaskFields({ ...opened, tags: ["docs", "ui"], dueOn: "2026-12-31" }, opened)).toEqual({
      tags: ["docs", "ui"],
      dueOn: "2026-12-31",
    });
  });
});

describe("an edit's conflicts with a change made meanwhile", () => {
  const mine = { title: "Write the docs" };

  it("are none when the other side changed nothing", () => {
    expect(conflictingTaskFields({ opened, mine, current: opened })).toEqual([]);
  });

  it("are none when the other side changed another field", () => {
    expect(conflictingTaskFields({ opened, mine, current: { ...opened, priority: "urgent" } })).toEqual([]);
  });

  it("name a field both changed, to different values", () => {
    const current = { ...opened, title: "Docs, rewritten", priority: "urgent" };
    expect(conflictingTaskFields({ opened, mine, current })).toEqual(["title"]);
  });

  it("are none when both changed a field to the same value", () => {
    expect(conflictingTaskFields({ opened, mine, current: { ...opened, title: "Write the docs" } })).toEqual([]);
  });

  it("compare lists and empty values by value", () => {
    const current = { ...opened, tags: ["docs", "api"], dueOn: null };
    expect(conflictingTaskFields({ opened, mine: { tags: ["docs", "ui"], dueOn: null }, current })).toEqual(["tags"]);
  });
});
