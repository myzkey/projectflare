import { describe, expect, it } from "vitest";
import { initialTaskValues } from "../apps/web/src/features/edit-task/model/initial-values";
import {
  taskDraftOf,
  taskDraftRecovery,
  valuesOfTaskDraft,
} from "../apps/web/src/features/edit-task/model/use-task-draft";

const initial = initialTaskValues({ firstStatus: "todo" });

describe("task drafts", () => {
  it("round-trips the form's values through a draft", () => {
    const values = { ...initial, title: "Draft", description: "Body", priority: "high", tags: "a, b", progress: 30 };
    const draft = taskDraftOf("task:new:prj_1", values, null);
    expect(draft).toMatchObject({ key: "task:new:prj_1", title: "Draft", markdown: "Body", baseRevision: null });
    expect(valuesOfTaskDraft(draft, initial)).toMatchObject({
      title: "Draft",
      priority: "high",
      tags: "a, b",
      progress: 30,
    });
  });

  it("drops a draft that holds what the form starts with, and offers one with changes", () => {
    expect(taskDraftRecovery(null, initial, null)).toBe("none");
    expect(taskDraftRecovery(taskDraftOf("k", initial, null), initial, null)).toBe("discard");
    expect(taskDraftRecovery(taskDraftOf("k", { ...initial, title: "New" }, null), initial, null)).toBe("offer");
  });

  it("warns when the task changed after the draft started", () => {
    const draft = taskDraftOf("task:tsk_1", { ...initial, title: "Mine" }, "2026-12-01T00:00:00Z");
    expect(taskDraftRecovery(draft, initial, "2026-12-02T00:00:00Z")).toBe("conflict");
    expect(taskDraftRecovery(draft, initial, "2026-12-01T00:00:00Z")).toBe("offer");
  });

  it("reads a draft without fields (written before them) from the form's values", () => {
    const old = { key: "k", title: "Old", markdown: "", baseRevision: null, updatedAt: 1 };
    expect(valuesOfTaskDraft(old, initial)).toMatchObject({ title: "Old", status: "todo", priority: "medium" });
  });
});
