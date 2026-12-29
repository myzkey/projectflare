import { beforeEach, describe, expect, it } from "vitest";
import type { Env } from "../packages/cloudflare/src/infrastructure/cloudflare/env";
import { field, hasField } from "../packages/cloudflare/src/presentation/http/request-body";
import { createApi } from "./support/api";
import { createTestDatabase, type TestDatabase, testDialects } from "./support/databases";

describe("a field sent in either spelling", () => {
  it("reads the camelCase name when the body has it, else the snake_case one; null counts as sent", () => {
    expect(field({ dueOn: "2026-01-02" }, "dueOn")).toBe("2026-01-02");
    expect(field({ due_on: "2026-01-02" } as { dueOn?: string }, "dueOn")).toBe("2026-01-02");
    expect(field({ dueOn: null, due_on: "2026-01-02" }, "dueOn")).toBeNull();
    expect(field({} as { dueOn?: string }, "dueOn")).toBeUndefined();
    expect(hasField({ due_on: null } as { dueOn?: string | null }, "dueOn")).toBe(true);
    expect(hasField({} as { dueOn?: string }, "dueOn")).toBe(false);
    expect(field({ bodyMarkdown: "a" }, "bodyMarkdown")).toBe("a");
    expect(field({ body_markdown: "b" } as { bodyMarkdown?: string }, "bodyMarkdown")).toBe("b");
  });
});

/** The body with its keys in snake_case (`dueOn` → `due_on`). */
const snake = (body: Record<string, unknown>) =>
  Object.fromEntries(
    Object.entries(body).map(([key, value]) => [key.replace(/[A-Z]/g, (c) => `_${c.toLowerCase()}`), value]),
  );

const pick = (value: Record<string, unknown>, keys: string[]) =>
  Object.fromEntries(keys.map((key) => [key, value[key]]));

describe.each(testDialects)("every write route takes both spellings of its fields alike on %s", (dialect) => {
  let env: Env;
  let db: TestDatabase;
  let me: string;
  let projectId: string;

  const api = createApi(() => env);

  /** Sends `body` in camelCase and in snake_case; both answers (picked) must be the same and as expected. */
  async function bothSpellings(
    send: (body: Record<string, unknown>) => Promise<{ status: number; body: any }>,
    body: Record<string, unknown>,
    keys: string[],
  ) {
    const camel = await send(body);
    const snaked = await send(snake(body));
    expect(camel.status, JSON.stringify(camel.body)).toBeLessThan(300);
    expect({ status: snaked.status, ...pick(snaked.body, keys) }).toEqual({
      status: camel.status,
      ...pick(camel.body, keys),
    });
    return camel.body;
  }

  beforeEach(async () => {
    db = await createTestDatabase(dialect);
    env = db.env;
    const signedIn = await api("GET", "/api/me");
    if (signedIn.status !== 200) throw new Error("sign-in failed");
    me = signedIn.body.id;
    projectId = (await api("POST", "/api/workspaces/ws_demo/projects", { name: "Spellings", slug: "spellings" })).body
      .id;
  });

  it("creates and changes a task", async () => {
    const parent = (await api("POST", `/api/projects/${projectId}/tasks`, { title: "Parent" })).body;
    const created = await bothSpellings(
      (body) => api("POST", `/api/projects/${projectId}/tasks`, { title: "Child", ...body }),
      {
        assigneeUserId: me,
        startsOn: "2026-03-01",
        dueOn: "2026-03-05",
        parentTaskId: parent.id,
        categoryName: "Bug",
        milestoneName: "v1",
        milestoneDueOn: "2026-04-01",
        externalUrl: "https://example.com/a",
        githubIssueUrl: "https://github.com/o/r/issues/1",
        backlogIssueUrl: "https://example.backlog.com/view/A-1",
      },
      [
        "assigneeUserId",
        "startsOn",
        "dueOn",
        "parentTaskId",
        "categoryName",
        "milestoneName",
        "externalUrl",
        "githubIssueUrl",
        "backlogIssueUrl",
      ],
    );
    expect(created).toMatchObject({
      assigneeUserId: me,
      externalUrl: "https://example.com/a",
      parentTaskId: parent.id,
    });

    const task = (await api("POST", `/api/projects/${projectId}/tasks`, { title: "Changed" })).body;
    const changed = await bothSpellings(
      (body) => api("PATCH", `/api/tasks/${task.id}`, body),
      {
        assigneeUserId: me,
        startsOn: "2026-05-01",
        dueOn: null,
        parentTaskId: parent.id,
        categoryId: created.categoryId,
        milestoneId: created.milestoneId,
      },
      ["assigneeUserId", "startsOn", "dueOn", "parentTaskId", "categoryId", "milestoneId"],
    );
    expect(changed).toMatchObject({ assigneeUserId: me, startsOn: "2026-05-01", dueOn: null });

    // The task changed twice above: its first version is stale.
    for (const body of [{ expectedVersion: task.version }, { expected_version: task.version }]) {
      expect((await api("PATCH", `/api/tasks/${task.id}`, { title: "Late", ...body })).status).toBe(409);
    }
    const other = (await api("POST", `/api/projects/${projectId}/tasks`, { title: "Other" })).body;
    await bothSpellings(
      (body) =>
        api("POST", `/api/tasks/${task.id}/dependencies`, body).then(async (answer) => {
          await db.exec("DELETE FROM task_dependencies");
          return answer;
        }),
      { dependsOnTaskId: other.id },
      ["dependsOnTaskId"],
    );
  });

  it("creates and changes a project, a status and a milestone", async () => {
    let n = 0;
    await bothSpellings(
      (body) => api("POST", "/api/workspaces/ws_demo/projects", { name: "P", slug: `p-${++n}`, ...body }),
      { startsOn: "2026-01-01", dueOn: "2026-12-31" },
      ["startsOn", "dueOn"],
    );
    await bothSpellings(
      (body) => api("PATCH", `/api/projects/${projectId}`, body),
      { startsOn: null, dueOn: "2026-06-30" },
      ["startsOn", "dueOn"],
    );
    const status = await bothSpellings(
      (body) => api("POST", `/api/projects/${projectId}/statuses`, { name: `Status ${++n}`, ...body }),
      { isDone: false, isArchived: false, isReview: true },
      ["isDone", "isArchived", "isReview"],
    );
    expect(status).toMatchObject({ isDone: 0, isArchived: 0, isReview: 1 });
    const unflagged = await bothSpellings(
      (body) => api("PATCH", `/api/projects/${projectId}/statuses/${status.id}`, body),
      { isReview: false },
      ["isReview"],
    );
    expect(unflagged.isReview).toBe(0);
    // A new project's Review status has the flag; its other statuses do not.
    const listed = (await api("GET", `/api/projects/${projectId}/statuses`)).body as { id: string; isReview: number }[];
    const flagOf = (id: string) => listed.find((one) => one.id === id)?.isReview;
    expect(["todo", "in_progress", "review", "done", "archived", status.id].map(flagOf)).toEqual([0, 0, 1, 0, 0, 0]);
    const milestone = await bothSpellings(
      (body) => api("POST", `/api/projects/${projectId}/milestones`, { name: `M ${++n}`, ...body }),
      { dueOn: "2026-02-01" },
      ["dueOn"],
    );
    expect(milestone.dueOn).toBe("2026-02-01");
  });

  it("creates, changes and moves a wiki page", async () => {
    let n = 0;
    const top = (await api("POST", `/api/projects/${projectId}/wiki`, { title: "Top", bodyMarkdown: "x" })).body;
    await bothSpellings(
      (body) => api("POST", `/api/projects/${projectId}/wiki`, { title: `Page ${++n}`, ...body }),
      { bodyMarkdown: "# Hello", parentPageId: top.id },
      ["bodyMarkdown", "parentPageId"],
    );
    const page = (await api("POST", `/api/projects/${projectId}/wiki`, { title: "Edited", bodyMarkdown: "a" })).body;
    await api("PATCH", `/api/wiki/${page.id}`, { bodyMarkdown: "a2" });
    for (const body of [{ expectedRevision: page.revision }, { expected_revision: page.revision }]) {
      expect((await api("PATCH", `/api/wiki/${page.id}`, { bodyMarkdown: "b", ...body })).status).toBe(409);
    }
    await bothSpellings(
      (body) => api("PATCH", `/api/wiki/${page.id}/parent`, body),
      { parentPageId: top.id, beforePageId: null },
      ["parentPageId"],
    );
  });
});
