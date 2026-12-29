// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { initialTaskValues, type TaskFormValues } from "../apps/web/src/features/edit-task/model/initial-values";
import {
  changedTaskFields,
  conflictingTaskFields,
  newCategoryValue,
  readTaskForm,
} from "../apps/web/src/features/edit-task/model/read-task-form";
import { saveTaskForm } from "../apps/web/src/features/edit-task/model/save-task-form";
import type { Task } from "../apps/web/src/shared/api";

function form(fields: Record<string, string>) {
  const element = document.createElement("form");
  for (const [name, value] of Object.entries(fields)) {
    const input = document.createElement("input");
    input.name = name;
    input.value = value;
    element.appendChild(input);
  }
  return element;
}

const task = {
  id: "tsk_1",
  project_id: "prj_1",
  title: "Write docs",
  description: "Explain setup",
  status: "todo",
  priority: "low",
  tags: ["docs"],
  progress: 0,
} as unknown as Task;

/** The form's inputs as they open with these values. */
function formOf(values: TaskFormValues): Record<string, string> {
  const { assigneeName: _name, newCategoryName: _new, ...fields } = values;
  return Object.fromEntries(Object.entries(fields).map(([name, value]) => [name, String(value)]));
}

describe("readTaskForm's category", () => {
  it("sends the chosen category's name, or none", () => {
    expect(readTaskForm(form({ categoryName: "Docs" })).categoryName).toBe("Docs");
    expect(readTaskForm(form({ categoryName: "" })).categoryName).toBe("");
  });

  it("sends the typed name when a new category is asked for", () => {
    const values = readTaskForm(form({ categoryName: newCategoryValue, newCategoryName: "  Design " }));
    expect(values.categoryName).toBe("Design");
  });
});

describe("an edit's conflicts with a change made meanwhile", () => {
  const opened = initialTaskValues({ task: { ...task, title: "Write docs", priority: "low" } });
  const changed = changedTaskFields(readTaskForm(form({ ...formOf(opened), title: "Write the docs" })), opened);

  it("sends only the fields the edit changed", () => {
    expect(changed).toEqual({ title: "Write the docs" });
  });

  it("is none when someone else changed another field", () => {
    const current = initialTaskValues({ task: { ...task, title: "Write docs", priority: "urgent" } });
    expect(conflictingTaskFields(changed, opened, current)).toEqual([]);
  });

  it("names a field both changed, to different values", () => {
    const current = initialTaskValues({ task: { ...task, title: "Docs, rewritten", priority: "low" } });
    expect(conflictingTaskFields(changed, opened, current)).toEqual(["title"]);
  });

  it("is none when both changed a field to the same value", () => {
    const current = initialTaskValues({ task: { ...task, title: "Write the docs", priority: "low" } });
    expect(conflictingTaskFields(changed, opened, current)).toEqual([]);
  });
});

describe("readTaskForm", () => {
  it("sends trimmed text, empty choices as null and the progress within 0 to 100", () => {
    const values = readTaskForm(
      form({
        title: "  Ship ",
        assigneeUserId: "",
        startsOn: "",
        dueOn: "2026-12-31",
        tags: " a, b ",
        progress: "150",
      }),
    );
    expect(values).toMatchObject({
      title: "Ship",
      assigneeUserId: null,
      startsOn: null,
      dueOn: "2026-12-31",
      tags: "a, b",
      progress: 100,
    });
  });
});

describe("saveTaskForm", () => {
  it("sends a new task whole", () => {
    const sent = saveTaskForm(form({ title: "New", status: "todo" }), null, {
      values: initialTaskValues({}),
      version: undefined,
    });
    expect(sent.taskId).toBeNull();
    expect(sent.values).toMatchObject({ title: "New", status: "todo" });
    expect(sent.expectedVersion).toBeUndefined();
  });

  it("sends only an edit's changes, against the version the form opened", () => {
    const edited = { ...task, version: 4 } as Task;
    const opened = initialTaskValues({ task: edited });
    const sent = saveTaskForm(form({ ...formOf(opened), title: "Write the docs" }), edited, {
      values: opened,
      version: 4,
    });
    expect(sent).toMatchObject({ taskId: "tsk_1", values: { title: "Write the docs" }, expectedVersion: 4 });
    expect(sent.mergeable?.({ ...edited, priority: "urgent" } as Task)).toBe(true);
    expect(sent.mergeable?.({ ...edited, title: "Docs, rewritten" } as Task)).toBe(false);
  });
});
