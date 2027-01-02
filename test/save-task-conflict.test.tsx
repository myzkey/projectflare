// @vitest-environment jsdom

import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useProjectMembers } from "@/entities/member";
import { useCategories, useMilestones, useSaveTask } from "@/entities/task";
import type { Task } from "@/shared/api";
import { notify } from "@/shared/lib";
import { StoryProviders } from "@/shared/storybook";
import { reply, stubApi } from "./support/app";
import { settle } from "./support/wait";

/** The task as the server has it at `version`, as a 409 task_version_conflict carries it. */
const current = (version: number) => ({ id: "tsk_1", project_id: "prj_1", title: "Write docs", version }) as Task;
const conflict = (version: number) =>
  reply({ error: "task_version_conflict", currentVersion: version, task: current(version) }, 409);

/**
 * Saving a task (useSaveTask) against an API that answers the task's updates with `answers`, in turn, and the
 * project's members, categories and milestones with empty lists; `requests` are the paths asked for so far.
 */
function saving(answers: Response[]) {
  const requests: string[] = [];
  const sent: Record<string, unknown>[] = [];
  stubApi((url, init) => {
    requests.push(`${init?.method ?? "GET"} ${url}`);
    if (init?.method === "PATCH") {
      sent.push(JSON.parse(String(init.body)));
      return answers.shift() ?? reply({ error: "unexpected_request" }, 500);
    }
    return /\/(members|categories|milestones)$/.test(url) ? reply([]) : undefined;
  });
  const wrapper = ({ children }: { children: ReactNode }) => <StoryProviders locale="en">{children}</StoryProviders>;
  const { result } = renderHook(
    () => {
      // What the task form offers to choose from.
      useProjectMembers("prj_1");
      useCategories("prj_1");
      useMilestones("prj_1");
      return useSaveTask("prj_1");
    },
    { wrapper },
  );
  const reads = (segment: string) => requests.filter((request) => request === `GET /api/projects/prj_1/${segment}`);
  return { save: result.current.mutateAsync, sent, reads };
}

describe("saving a task changed by someone else meanwhile (409 task_version_conflict)", () => {
  afterEach(() => {
    cleanup();
    act(() => notify.clear());
    vi.unstubAllGlobals();
  });

  const edit = { taskId: "tsk_1", values: { title: "Write the docs" }, expectedVersion: 1 };

  it("saves on the task's new version when the other change leaves this one's fields alone", async () => {
    const seen: number[] = [];
    const { save, sent } = saving([conflict(2), reply({ ...current(3), title: "Write the docs" })]);
    const saved = await save({
      ...edit,
      mergeable: (task) => {
        seen.push(task.version ?? -1);
        return true;
      },
    });
    expect(saved).toMatchObject({ id: "tsk_1", title: "Write the docs", version: 3 });
    expect(sent).toEqual([
      { title: "Write the docs", expectedVersion: 1 },
      { title: "Write the docs", expectedVersion: 2 },
    ]);
    // Asked about the task as the conflict carried it.
    expect(seen).toEqual([2]);
  });

  it("gives up after three attempts on a task that keeps changing", async () => {
    const { save, sent } = saving([conflict(2), conflict(3), conflict(4), reply(current(5))]);
    await expect(save({ ...edit, mergeable: () => true })).rejects.toMatchObject({
      code: "task_version_conflict",
      status: 409,
    });
    expect(sent.map((body) => body.expectedVersion)).toEqual([1, 2, 3]);
  });

  it("does not save again when the other change touched the same fields", async () => {
    const { save, sent } = saving([conflict(2), reply(current(3))]);
    await expect(save({ ...edit, mergeable: () => false })).rejects.toMatchObject({
      code: "task_version_conflict",
      details: { current_version: 2, task: { id: "tsk_1", version: 2 } },
    });
    expect(sent).toHaveLength(1);
  });

  it("does not save again when nothing says whether the changes can be merged", async () => {
    const { save, sent } = saving([conflict(2), reply(current(3))]);
    await expect(save(edit)).rejects.toMatchObject({ code: "task_version_conflict" });
    expect(sent).toHaveLength(1);
  });

  it("does not save again after a conflict that carries no task, or after another error", async () => {
    const bare = saving([reply({ error: "task_version_conflict" }, 409), reply(current(3))]);
    await expect(bare.save({ ...edit, mergeable: () => true })).rejects.toMatchObject({ status: 409 });
    expect(bare.sent).toHaveLength(1);
    cleanup();

    const other = saving([reply({ error: "forbidden" }, 403), reply(current(3))]);
    await expect(other.save({ ...edit, mergeable: () => true })).rejects.toMatchObject({ code: "forbidden" });
    expect(other.sent).toHaveLength(1);
  });

  it("sends no version for a change made against none", async () => {
    const { save, sent } = saving([reply(current(2))]);
    await save({ taskId: "tsk_1", values: { title: "Write the docs" } });
    expect(sent).toEqual([{ title: "Write the docs" }]);
  });
});

describe("saving a task with a choice that was taken away meanwhile", () => {
  afterEach(() => {
    cleanup();
    act(() => notify.clear());
    vi.unstubAllGlobals();
  });

  it.each([
    ["assignee_not_member", "members"],
    ["assignee_not_project_member", "members"],
    ["category_not_found", "categories"],
    ["milestone_not_found", "milestones"],
  ])("reads the choices again after %s: the project's %s", async (code, segment) => {
    const { save, reads } = saving([reply({ error: code }, 400)]);
    await waitFor(() =>
      expect(["members", "categories", "milestones"].map((name) => reads(name).length)).toEqual([1, 1, 1]),
    );
    await expect(save({ taskId: "tsk_1", values: { title: "Write the docs" } })).rejects.toMatchObject({ code });
    await waitFor(() => expect(reads(segment)).toHaveLength(2));
    // Only those: the other choices are as they were.
    await settle();
    expect(["members", "categories", "milestones"].map((name) => reads(name).length).sort()).toEqual([1, 1, 2]);
  });

  it("reads nothing again after another refusal", async () => {
    const { save, reads } = saving([reply({ error: "invalid_title" }, 400)]);
    await waitFor(() =>
      expect(["members", "categories", "milestones"].map((name) => reads(name).length)).toEqual([1, 1, 1]),
    );
    await expect(save({ taskId: "tsk_1", values: { title: "" } })).rejects.toMatchObject({ code: "invalid_title" });
    await settle();
    expect(["members", "categories", "milestones"].map((name) => reads(name).length)).toEqual([1, 1, 1]);
  });
});
