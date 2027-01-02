// @vitest-environment jsdom

import { cleanup, renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { StoryProviders } from "@/shared/storybook";
import { afterEach, describe, expect, it, vi } from "vitest";
import { withSavedTasks } from "@/entities/task/api/task-cache";
import { useTasks, useUpdateTask } from "@/entities/task/api/task-queries";
import { isOpenTask } from "@/entities/task/model/open-task";
import { createTaskJoiner, type TaskReferences } from "@/entities/task/model/task-references";
import type { Milestone, ProjectMember, Task, TaskCategory, TaskStatusDefinition } from "@/shared/api";
import { settle } from "./support/wait";

const status = (id: string, name: string, position: number, isDone = 0): TaskStatusDefinition => ({
  id,
  project_id: "prj_1",
  name,
  color: `#${String(position).repeat(6)}`,
  position,
  is_done: isDone,
  is_archived: 0,
  is_review: 0,
  created_at: "2026-12-01T00:00:00Z",
  updated_at: "2026-12-01T00:00:00Z",
});
const statuses = [status("todo", "Todo", 1), status("doing", "Doing", 2), status("done", "Done", 3, 1)];
const categories: TaskCategory[] = [{ id: "cat_ui", project_id: "prj_1", name: "Design", color: "#ff0000" }];
const milestones: Milestone[] = [{ id: "ms_beta", project_id: "prj_1", name: "Beta", due_on: "2027-02-01" }];
const members: ProjectMember[] = [
  {
    user_id: "usr_mia",
    email: "mia@example.com",
    name: "Mia Chen",
    role: "editor",
    workspace_role: "member",
    created_at: "2026-12-01T00:00:00Z",
  },
];

/** A task as the project's list sends it: what it refers to by id only. */
const listed = (id: string, fields: Partial<Task> = {}): Task =>
  ({
    id,
    project_id: "prj_1",
    title: id,
    description: null,
    status: "todo",
    priority: "medium",
    assignee_user_id: null,
    parent_task_id: null,
    category_id: null,
    milestone_id: null,
    tags: [],
    starts_on: null,
    due_on: null,
    progress: 0,
    source: null,
    created_at: "2026-12-01T00:00:00Z",
    version: 1,
    ...fields,
  }) as Task;

const references: TaskReferences = { statuses, categories, milestones, members };

describe("createTaskJoiner", () => {
  it("names a listed task's status, category, milestone and assignee from the project's", () => {
    const join = createTaskJoiner(references);
    const task = join(
      listed("a", { status: "done", category_id: "cat_ui", milestone_id: "ms_beta", assignee_user_id: "usr_mia" }),
    );
    expect(task).toMatchObject({
      status_name: "Done",
      status_color: "#333333",
      status_position: 3,
      status_is_done: 1,
      status_is_archived: 0,
      category_name: "Design",
      category_color: "#ff0000",
      milestone_name: "Beta",
      milestone_due_on: "2027-02-01",
      assignee_name: "Mia Chen",
    });
    // Core's rule for what is open reads the flags the join gives.
    expect(isOpenTask(task)).toBe(false);
    expect(isOpenTask(join(listed("b")))).toBe(true);
  });

  it("names nothing a task does not refer to, and a status the project no longer has as none (open)", () => {
    const task = createTaskJoiner(references)(listed("a", { status: "removed" }));
    expect(task).toMatchObject({
      status_name: null,
      status_position: null,
      status_is_done: null,
      category_name: null,
      milestone_name: null,
      milestone_due_on: null,
      assignee_name: null,
    });
    expect(isOpenTask(task)).toBe(true);
  });

  it("lets the references win over what a task carries, and fills in what they do not know from it", () => {
    const join = createTaskJoiner(references);
    // A task changed in place (a card moved, the category picked) keeps old names: its ids say what it is now.
    const moved = join(
      listed("a", { status: "doing", status_name: "Todo", category_id: "cat_ui", category_name: "X" }),
    );
    expect(moved).toMatchObject({ status_name: "Doing", status_position: 2, category_name: "Design" });
    // A category a change just made (the answer names it), an assignee who left the project (the list names them).
    const fresh = join(
      listed("b", {
        category_id: "cat_new",
        category_name: "New",
        category_color: "#00ff00",
        assignee_user_id: "usr_gone",
        assignee_name: "Gone Person",
      }),
    );
    expect(fresh).toMatchObject({ category_name: "New", category_color: "#00ff00", assignee_name: "Gone Person" });
    // A task no longer in a category or assigned names neither, whatever it carried.
    const cleared = join(listed("c", { category_id: null, category_name: "Design", assignee_name: "Mia Chen" }));
    expect(cleared).toMatchObject({ category_name: null, assignee_name: null });
  });

  it("keeps a task's own fields when a reference could not be read", () => {
    const join = createTaskJoiner({ ...references, statuses: undefined });
    const task = join(listed("a", { status_name: "Own", status_position: 7 }));
    expect(task).toMatchObject({ status_name: "Own", status_position: 7 });
  });

  it("joins each task once: the same task gives the same object", () => {
    const join = createTaskJoiner(references);
    const task = listed("a");
    expect(join(task)).toBe(join(task));
    expect(join(listed("a"))).not.toBe(join(task));
  });
});

describe("withSavedTasks with the project's statuses", () => {
  it("places a saved task among listed ones (statuses by id) by the project's statuses", () => {
    const list = [listed("a", { status: "todo" }), listed("b", { status: "doing" }), listed("c", { status: "done" })];
    // The answer to a change is a whole task, with its status place; the listed ones have none.
    const saved = listed("a", { status: "done", status_position: 3, version: 2 });
    expect(withSavedTasks(list, [saved], false, statuses)?.map((task) => task.id)).toEqual(["b", "a", "c"]);
    const made = listed("d", { status: "doing", due_on: "2026-12-01" });
    expect(withSavedTasks(list, [made], true, statuses)?.map((task) => task.id)).toEqual(["a", "d", "b", "c"]);
  });
});

describe("useTasks", () => {
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  const wrapper = ({ children }: { children: ReactNode }) => <StoryProviders locale="en">{children}</StoryProviders>;

  function respond(answers: Partial<Record<string, () => Promise<unknown>>>) {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = `${init?.method ?? "GET"} ${String(input).split("?")[0] ?? ""}`.replace(/^GET /, "");
        const answer = answers[url];
        const body = answer ? await answer() : { error: "not_found" };
        return new Response(JSON.stringify(body), {
          status: answer ? 200 : 404,
          headers: { "content-type": "application/json" },
        });
      }),
    );
  }

  it("gives no task before the references have come, then every task named and coloured", async () => {
    let releaseStatuses: () => void = () => {};
    const statusesCame = new Promise<void>((resolve) => {
      releaseStatuses = resolve;
    });
    respond({
      "/api/projects/prj_1/tasks": async () => [
        listed("a", { status: "doing", category_id: "cat_ui", milestone_id: "ms_beta", assignee_user_id: "usr_mia" }),
        listed("b", { status: "doing", due_on: "2027-01-01" }),
      ],
      // The saved task, as the API answers a change: whole, its status named.
      "PATCH /api/tasks/b": async () =>
        listed("b", { status: "done", status_name: "Done", status_position: 3, due_on: "2027-01-01", version: 2 }),
      "/api/projects/prj_1/statuses": async () => {
        await statusesCame;
        return statuses;
      },
      "/api/projects/prj_1/categories": async () => categories,
      "/api/projects/prj_1/milestones": async () => milestones,
      "/api/projects/prj_1/members": async () => members,
    });
    const { result } = renderHook(() => ({ ...useTasks("prj_1"), update: useUpdateTask("prj_1") }), { wrapper });

    await waitFor(() => expect(vi.mocked(fetch).mock.calls.length).toBeGreaterThanOrEqual(5));
    await settle();
    // The list has come, the statuses not: nothing is drawn without its status colour.
    expect(result.current.tasks).toEqual([]);
    expect(result.current.isPending).toBe(true);

    releaseStatuses();
    await waitFor(() => expect(result.current.isPending).toBe(false));
    expect(result.current.tasks[0]).toMatchObject({
      status_name: "Doing",
      status_color: "#222222",
      category_name: "Design",
      category_color: "#ff0000",
      milestone_name: "Beta",
      assignee_name: "Mia Chen",
    });

    // A task changed in the cache (a card moved) is joined again with its new status; the others keep their objects.
    const [first, second] = result.current.tasks;
    result.current.update.mutate({ task: second as Task, patch: { status: "done" } });
    await waitFor(() => expect(result.current.tasks.find((task) => task.id === "b")?.status_name).toBe("Done"));
    expect(result.current.tasks.find((task) => task.id === "a")).toBe(first);
    expect(result.current.tasks.find((task) => task.id === "b")).toMatchObject({ status_is_done: 1 });
  });

  it("joins the list once for every view reading it: they share the tasks, also after a change", async () => {
    respond({
      "/api/projects/prj_1/tasks": async () => [listed("a", { category_id: "cat_ui" }), listed("b")],
      "PATCH /api/tasks/b": async () => listed("b", { status: "done", version: 2 }),
      "/api/projects/prj_1/statuses": async () => statuses,
      "/api/projects/prj_1/categories": async () => categories,
      "/api/projects/prj_1/milestones": async () => milestones,
      "/api/projects/prj_1/members": async () => members,
    });
    // A calendar draws a list for each day with tasks, each reading the project's whole list (35 in a month view):
    // each joining it on its own held as many copies of every task.
    const { result } = renderHook(
      () => ({
        views: Array.from({ length: 5 }, () => useTasks("prj_1")),
        update: useUpdateTask("prj_1"),
      }),
      { wrapper },
    );
    await waitFor(() => expect(result.current.views.every((view) => !view.isPending)).toBe(true));
    const [first, ...others] = result.current.views.map((view) => view.tasks);
    expect(first?.[0]).toMatchObject({ category_name: "Design" });
    for (const tasks of others) expect(tasks).toBe(first);

    result.current.update.mutate({ task: first?.[1] as Task, patch: { status: "done" } });
    await waitFor(() => expect(result.current.views[0]?.tasks[1]?.status_name).toBe("Done"));
    const [changed, ...rest] = result.current.views.map((view) => view.tasks);
    for (const tasks of rest) expect(tasks).toBe(changed);
    // The task that did not change keeps its object.
    expect(changed?.[0]).toBe(first?.[0]);
  });

  it("shows the tasks when a reference cannot be read, with what they carry", async () => {
    respond({
      "/api/projects/prj_1/tasks": async () => [listed("a", { assignee_user_id: "usr_gone", assignee_name: "Gone" })],
      "/api/projects/prj_1/statuses": async () => statuses,
      "/api/projects/prj_1/categories": async () => categories,
      "/api/projects/prj_1/milestones": async () => milestones,
    });
    const { result } = renderHook(() => useTasks("prj_1"), { wrapper });
    await waitFor(() => expect(result.current.isPending).toBe(false));
    expect(result.current.tasks[0]).toMatchObject({ status_name: "Todo", assignee_name: "Gone" });
  });
});
