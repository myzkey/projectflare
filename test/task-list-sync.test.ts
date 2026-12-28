import { afterEach, describe, expect, it, vi } from "vitest";
import { maxTasksPerProject } from "../packages/core/src/domain/task-input";
import { taskKeys } from "../apps/web/src/entities/task/api/task-cache";
import {
  forgetTaskListCursor,
  readTaskList,
  withTaskChanges,
} from "../apps/web/src/entities/task/api/task-list-changes";
import { createQueryClient } from "../apps/web/src/shared/api/query-client";
import type { Task } from "@/shared/api";

const task = (id: string, fields: Partial<Task> = {}): Task =>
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

const statuses = [
  { id: "todo", position: 1 },
  { id: "doing", position: 2 },
];

describe("withTaskChanges", () => {
  const list = [task("a"), task("b", { due_on: "2026-12-10" }), task("c", { status: "doing" })];

  it("replaces changed tasks, adds new ones, and puts the list in its order by the project's statuses", () => {
    const next = withTaskChanges(
      list,
      [task("b", { status: "doing", version: 2 }), task("d", { due_on: "2026-12-01" })],
      statuses,
    );
    expect(next.map((item) => item.id)).toEqual(["d", "a", "b", "c"]);
    expect(next.find((item) => item.id === "b")).toMatchObject({ status: "doing", version: 2, description: null });
    // The tasks that did not change are the same objects: nothing else is drawn again.
    expect(next.find((item) => item.id === "a")).toBe(list[0]);
    expect(next.find((item) => item.id === "c")).toBe(list[2]);
  });

  it("keeps a newer version the list holds (a change answered after the changes were read)", () => {
    const held = [task("a", { title: "Newer", version: 3 })];
    expect(withTaskChanges(held, [task("a", { title: "Older", version: 2 })], statuses)[0]).toBe(held[0]);
  });

  it("gives the list itself when nothing changed", () => {
    expect(withTaskChanges(list, [], statuses)).toBe(list);
  });
});

describe("readTaskList", () => {
  afterEach(() => vi.unstubAllGlobals());

  type Answer = { body: unknown; cursor?: string };
  /** Answers the list's reads in turn: the whole list without `changedSince`, its changes with it. */
  function serve(answers: { whole: Answer[]; changes: Answer[] }) {
    const requests: string[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        requests.push(url);
        const answer = (url.includes("changedSince=") ? answers.changes : answers.whole).shift();
        if (!answer) throw new Error(`unexpected request ${url}`);
        const headers = new Headers({ "content-type": "application/json" });
        if (answer.cursor) headers.set("x-task-cursor", answer.cursor);
        return new Response(JSON.stringify(answer.body), { status: 200, headers });
      }),
    );
    return requests;
  }

  /** A client with the project's statuses, as the views read them with the list. */
  function client() {
    const queryClient = createQueryClient(undefined);
    queryClient.setQueryData(taskKeys.statuses("prj_1"), statuses);
    return queryClient;
  }

  /** One read, its result kept in the cache as the list's query keeps it. */
  async function read(queryClient: ReturnType<typeof client>, signal?: AbortSignal) {
    const { tasks } = await readTaskList(queryClient, "prj_1", signal);
    queryClient.setQueryData(taskKeys.list("prj_1"), tasks);
    return tasks;
  }

  it("reads the list whole once, then only its changes, taken into the cached list", async () => {
    const requests = serve({
      whole: [{ body: [task("a"), task("b")], cursor: "7" }],
      changes: [
        { body: { reset: false, cursor: "9", tasks: [task("b", { status: "doing", version: 2 }), task("c")] } },
        { body: { reset: false, cursor: "9", tasks: [] } },
      ],
    });
    const queryClient = client();
    expect((await read(queryClient)).map((item) => item.id)).toEqual(["a", "b"]);
    const second = await read(queryClient);
    expect(second.map((item) => item.id)).toEqual(["a", "c", "b"]);
    expect(second.find((item) => item.id === "b")?.status).toBe("doing");
    // Nothing changed: the cached list itself.
    const cached = queryClient.getQueryData(taskKeys.list("prj_1"));
    expect((await readTaskList(queryClient, "prj_1")).tasks).toBe(cached);
    expect(requests).toEqual([
      "/api/projects/prj_1/tasks",
      "/api/projects/prj_1/tasks?changedSince=7",
      "/api/projects/prj_1/tasks?changedSince=9",
    ]);
  });

  it("reads the list whole when the server says so, or gave no cursor", async () => {
    const requests = serve({
      whole: [
        { body: [task("a")], cursor: "3" },
        // A project past the limit: no cursor, so whole again next time.
        { body: [task("a"), task("b")] },
        { body: [task("a"), task("b"), task("c")], cursor: "5" },
      ],
      changes: [{ body: { reset: true } }],
    });
    const queryClient = client();
    await read(queryClient);
    expect((await read(queryClient)).map((item) => item.id)).toEqual(["a", "b"]);
    expect((await read(queryClient)).map((item) => item.id)).toEqual(["a", "b", "c"]);
    expect(requests).toEqual([
      "/api/projects/prj_1/tasks",
      "/api/projects/prj_1/tasks?changedSince=3",
      "/api/projects/prj_1/tasks",
      "/api/projects/prj_1/tasks",
    ]);
  });

  it(`reads the list whole when the changes would make it longer than ${maxTasksPerProject}`, async () => {
    const full = Array.from({ length: maxTasksPerProject }, (_, index) => task(`t${index}`));
    const requests = serve({
      whole: [
        { body: full, cursor: "1" },
        { body: full, cursor: "2" },
      ],
      changes: [{ body: { reset: false, cursor: "2", tasks: [task("extra")] } }],
    });
    const queryClient = client();
    await read(queryClient);
    expect(await read(queryClient)).toHaveLength(maxTasksPerProject);
    expect(requests.at(-1)).toBe("/api/projects/prj_1/tasks");
  });

  it("reads the list whole after the cached copy was put back, or when there is no copy", async () => {
    const requests = serve({
      whole: [
        { body: [task("a")], cursor: "1" },
        { body: [task("a")], cursor: "2" },
        { body: [task("a")], cursor: "3" },
      ],
      changes: [],
    });
    const queryClient = client();
    await read(queryClient);
    forgetTaskListCursor(queryClient, "prj_1");
    await read(queryClient);
    queryClient.removeQueries({ queryKey: taskKeys.list("prj_1") });
    await readTaskList(queryClient, "prj_1");
    expect(requests).toEqual(["/api/projects/prj_1/tasks", "/api/projects/prj_1/tasks", "/api/projects/prj_1/tasks"]);
  });

  it("keeps the cursor of the cached copy when a read is cancelled on its way (its answer is not kept)", async () => {
    const cancelled = new AbortController();
    const requests = serve({
      whole: [{ body: [task("a")], cursor: "4" }],
      changes: [
        { body: { reset: false, cursor: "6", tasks: [task("b")] } },
        { body: { reset: false, cursor: "6", tasks: [task("b")] } },
      ],
    });
    const queryClient = client();
    await read(queryClient);
    const pending = readTaskList(queryClient, "prj_1", cancelled.signal);
    cancelled.abort();
    await pending;
    expect((await read(queryClient)).map((item) => item.id)).toEqual(["a", "b"]);
    expect(requests.slice(1)).toEqual([
      "/api/projects/prj_1/tasks?changedSince=4",
      "/api/projects/prj_1/tasks?changedSince=4",
    ]);
  });
});
