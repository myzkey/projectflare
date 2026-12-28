import { afterEach, describe, expect, it, vi } from "vitest";
import { ApiError, api, type Task } from "@/shared/api";
import { isTaskOf, readTask } from "../apps/web/src/entities/task/api/task-queries";

const later = { id: "tsk_later", project_id: "prj_1", task_key: "ONE-7", title: "Made later" } as Task;

function arrange(found: { byId?: Task; byKey?: Task }, failure = new ApiError("task_not_found", 404, "/api")) {
  const byId = vi
    .spyOn(api, "task")
    .mockImplementation((id) => (found.byId?.id === id ? Promise.resolve(found.byId) : Promise.reject(failure)));
  const byKey = vi
    .spyOn(api, "taskByKey")
    .mockImplementation((_workspaceId, key) =>
      found.byKey?.task_key === key.toUpperCase() ? Promise.resolve(found.byKey) : Promise.reject(failure),
    );
  return { byId, byKey };
}

/** The task page and the edit form read a task the loaded list does not have on its own (useTaskWithDescription). */
describe("readTask", () => {
  afterEach(() => vi.restoreAllMocks());

  it("reads a task by its id", async () => {
    const { byKey } = arrange({ byId: later });
    expect(await readTask("tsk_later", { workspaceId: "ws_1" })).toBe(later);
    expect(byKey).not.toHaveBeenCalled();
  });

  it("finds a task the list does not have by a key routing has not learned, in the organization", async () => {
    const { byId, byKey } = arrange({ byKey: later });
    expect(await readTask("one-7", { workspaceId: "ws_1" })).toBe(later);
    expect(byKey).toHaveBeenCalledWith("ws_1", "one-7");
    // A key is looked up as a key first: no read by id that cannot find it (a task opened by its link).
    expect(byId).not.toHaveBeenCalled();
  });

  it("finds nothing for an id or a key no task has", async () => {
    const { byKey } = arrange({});
    expect(await readTask("tsk_gone", { workspaceId: "ws_1" })).toBeNull();
    expect(byKey).not.toHaveBeenCalled();
    expect(await readTask("ONE-99", { workspaceId: "ws_1" })).toBeNull();
    expect(byKey).toHaveBeenCalledWith("ws_1", "ONE-99");
  });

  it("does not look up a key without the organization, or for a task the list has", async () => {
    const { byKey } = arrange({ byKey: later });
    expect(await readTask("ONE-7", { workspaceId: null })).toBeNull();
    await expect(readTask("ONE-7", null)).rejects.toThrow(ApiError);
    expect(byKey).not.toHaveBeenCalled();
  });

  it("lets another failure through", async () => {
    arrange({}, new ApiError("internal_error", 500, "/api"));
    await expect(readTask("ONE-7", { workspaceId: "ws_1" })).rejects.toThrow(ApiError);
  });
});

describe("isTaskOf", () => {
  it("names a task by its id or its key, in any case", () => {
    expect(isTaskOf(later, "tsk_later")).toBe(true);
    expect(isTaskOf(later, "one-7")).toBe(true);
    expect(isTaskOf(later, "ONE-8")).toBe(false);
    expect(isTaskOf(later, null)).toBe(false);
  });
});
