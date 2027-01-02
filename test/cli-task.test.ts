import { beforeEach, describe, expect, it } from "vitest";
import type { HttpClientOptions } from "../packages/cli/src/adapters/http-client.ts";
import { displayWidth } from "../packages/cli/src/presentation/table.ts";
import { origin, useWorkerCli } from "./support/cli-worker";
import { type TestDatabase, testDialects } from "./support/databases";

// task list, view, create and update against the Worker (docs/cli.md#commands).

describe.each(testDialects)("cli commands against the Worker on %s", (dialect) => {
  const t = useWorkerCli(dialect);
  const { cli, json, login, createToken, workerFetch } = t;
  let db: TestDatabase;
  beforeEach(() => {
    ({ db } = t);
  });

  it("task list shows the project's open tasks, filters them and fails without a project", async () => {
    const { token } = await createToken({ accessLevel: "read" });
    expect((await login(token)).code).toBe(0);
    const table = await cli(["task", "list", "--project", "prj_a"]);
    expect(table).toMatchObject({ code: 0, stderr: "" });
    const rows = table.stdout
      .trimEnd()
      .split("\n")
      .map((line) => line.split(/\s{2,}/));
    expect(rows).toEqual([
      ["KEY", "STATUS", "PRIORITY", "DUE", "TITLE"],
      ["ALP-3", "Todo", "low", "-", "仕様を書く"],
      ["ALP-1", "作業中", "high", "-", "Write the spec"],
    ]);
    // Wide characters take two columns: every TITLE starts in the same column.
    const lines = table.stdout.trimEnd().split("\n");
    const titleColumn = (line: string) => displayWidth(line.slice(0, line.lastIndexOf("  ") + 2));
    expect(new Set(lines.map(titleColumn)).size).toBe(1);

    const all = await json(["task", "list", "--project", "prj_a", "--all"]);
    expect(all.envelope.data.map((task: { taskKey: string }) => task.taskKey)).toEqual(["ALP-3", "ALP-1", "ALP-2"]);
    const done = await json(["task", "list", "--project", "prj_a", "--status", "done"]);
    expect(done.envelope.data.map((task: { id: string }) => task.id)).toEqual(["tsk_a2"]);
    const named = await json(["task", "list", "--project", "prj_a", "--status", "作業中"]);
    expect(named.envelope.data.map((task: { id: string }) => task.id)).toEqual(["tsk_a1"]);
    expect(await json(["task", "list", "--project", "prj_a", "--status", "nope"])).toMatchObject({
      code: 2,
      envelope: { error: { code: "invalid_argument" } },
    });

    const me = (await json(["status", "--check"])).envelope.data.server.identity.user.id;
    await db.exec(`UPDATE tasks SET assignee_user_id = '${me}' WHERE id = 'tsk_a3'`);
    const mine = await json(["task", "list", "--project", "prj_a", "--assignee", "me"]);
    expect(mine.envelope.data.map((task: { id: string }) => task.id)).toEqual(["tsk_a3"]);
    const nobody = await json(["task", "list", "--project", "prj_a", "--assignee", "none"]);
    expect(nobody.envelope.data.map((task: { id: string }) => task.id)).toEqual(["tsk_a1"]);

    expect(await json(["task", "list"])).toMatchObject({ code: 2, envelope: { error: { code: "missing_argument" } } });
    const scoped = await createToken({ accessLevel: "read", projectIds: ["prj_b"] });
    const env = { PROJECTFLARE_URL: origin, PROJECTFLARE_TOKEN: scoped.token };
    expect(await json(["task", "list", "--project", "prj_a"], { env })).toMatchObject({
      code: 6,
      envelope: { error: { code: "not_found" } },
    });
  });

  it("task view finds a task by key, number or id, and prints its description safely", async () => {
    const { token } = await createToken({ accessLevel: "read" });
    expect((await login(token)).code).toBe(0);
    const text = await cli(["task", "view", "alp-1"]);
    expect(text).toMatchObject({ code: 0, stderr: "" });
    const lines = text.stdout.split("\n");
    expect(lines[0]).toBe("ALP-1  Write the spec");
    expect(lines).toContain("Status:    作業中");
    expect(lines).toContain("Priority:  high");
    expect(lines).toContain("ID:        tsk_a1");
    expect(lines.slice(-3)).toEqual(["First line", "�[2Jsecond", ""]);

    for (const argv of [["ALP-1"], ["1", "--project", "prj_a"], ["tsk_a1"]]) {
      const found = await json(["task", "view", ...argv]);
      expect(found.envelope).toMatchObject({ ok: true, data: { id: "tsk_a1", description: expect.any(String) } });
    }
    expect(await json(["task", "view", "1"])).toMatchObject({
      code: 2,
      envelope: { error: { code: "missing_argument" } },
    });
    expect(await json(["task", "view", "ALP-99"])).toMatchObject({
      code: 6,
      envelope: { error: { code: "not_found" } },
    });
    expect(await json(["task", "view", "no such/task"])).toMatchObject({
      code: 2,
      envelope: { error: { code: "invalid_argument" } },
    });
    expect(await json(["task", "view"])).toMatchObject({ code: 2 });

    // A token limited to one project cannot see another project's task, by any name.
    const scoped = await createToken({ accessLevel: "read", projectIds: ["prj_a"] });
    const env = { PROJECTFLARE_URL: origin, PROJECTFLARE_TOKEN: scoped.token };
    for (const name of ["BET-1", "tsk_b1"]) {
      expect(await json(["task", "view", name], { env })).toMatchObject({
        code: 6,
        envelope: { error: { code: "not_found" } },
      });
    }
  });

  it("task create makes a task from the options given, and a read-only token cannot", async () => {
    const { token } = await createToken({ accessLevel: "write" });
    expect((await login(token)).code).toBe(0);
    const text = await cli(["task", "create", "--project", "prj_a", "Write", "the", "docs"]);
    expect(text).toMatchObject({ code: 0, stderr: "", stdout: "Created ALP-4: Write the docs\n" });

    const created = await json(
      [
        "task",
        "create",
        "--project",
        "prj_a",
        "Plan the release",
        "--status",
        "作業中",
        "--priority",
        "urgent",
        "--assignee",
        "me",
        "--due",
        "2027-01-15",
        "--tags",
        "cli, release",
        "--parent",
        "ALP-1",
        "--description",
        "-",
      ],
      { stdin: "From **stdin**\n" },
    );
    expect(created.envelope).toMatchObject({
      ok: true,
      data: {
        taskKey: "ALP-5",
        title: "Plan the release",
        status: "doing",
        priority: "urgent",
        dueOn: "2027-01-15",
        tags: ["cli", "release"],
        parentTaskId: "tsk_a1",
        description: "From **stdin**\n",
      },
    });
    expect(created.envelope.data.assigneeUserId).toBeTruthy();

    // The server checks the values: a bad one is refused with exit 6, and nothing is made.
    expect(await json(["task", "create", "--project", "prj_a", "Bad", "--priority", "someday"])).toMatchObject({
      code: 6,
      envelope: { error: { code: "invalid_request" } },
    });
    expect(await db.get("SELECT COUNT(*) AS n FROM tasks WHERE title = 'Bad'")).toEqual({ n: 0 });

    const reader = await createToken({ accessLevel: "read" });
    const env = { PROJECTFLARE_URL: origin, PROJECTFLARE_TOKEN: reader.token };
    expect(await json(["task", "create", "--project", "prj_a", "Nope"], { env })).toMatchObject({
      code: 4,
      envelope: { error: { code: "permission_denied" } },
    });
    expect(await json(["task", "create", "Nope"])).toMatchObject({ code: 2 });
  });

  it("task update changes only the options given, against the version it read", async () => {
    const { token } = await createToken({ accessLevel: "write" });
    expect((await login(token)).code).toBe(0);
    const before = (await json(["task", "view", "ALP-1"])).envelope.data;
    const text = await cli(["task", "update", "ALP-1", "--status", "done"]);
    expect(text).toMatchObject({ code: 0, stdout: "Updated ALP-1: Write the spec\n" });
    const after = (await json(["task", "view", "ALP-1"])).envelope.data;
    expect(after).toMatchObject({ status: "done", priority: "high", description: before.description });
    expect(after.version).toBeGreaterThan(before.version);

    const cleared = await json(["task", "update", "ALP-1", "--title", "Renamed", "--due", "none", "--progress", "40"]);
    expect(cleared.envelope.data).toMatchObject({ title: "Renamed", dueOn: null, progress: 40 });

    expect(await json(["task", "update", "ALP-1"])).toMatchObject({
      code: 2,
      envelope: { error: { code: "missing_argument" } },
    });
    expect(await json(["task", "update", "ALP-1", "--progress", "half"])).toMatchObject({ code: 2 });
    expect(await json(["task", "update", "ALP-1", "--status", "nope"])).toMatchObject({ code: 2 });

    // Someone else's change between the read and the write: refused, nothing overwritten.
    let changedMeanwhile = false;
    const racing: HttpClientOptions["fetch"] = async (input, init) => {
      if (init?.method === "PATCH" && !changedMeanwhile) {
        changedMeanwhile = true;
        await db.exec("UPDATE tasks SET title = 'Theirs', version = version + 1 WHERE id = 'tsk_a1'");
      }
      return workerFetch(input, init);
    };
    expect(await json(["task", "update", "ALP-1", "--title", "Mine"], { fetch: racing })).toMatchObject({
      code: 6,
      envelope: { error: { code: "conflict" } },
    });
    expect(await db.get("SELECT title FROM tasks WHERE id = 'tsk_a1'")).toEqual({ title: "Theirs" });
  });
});
