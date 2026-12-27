import { beforeEach, describe, expect, it } from "vitest";
import worker from "../packages/cloudflare/src";
import type { Env } from "../packages/cloudflare/src/infrastructure/cloudflare/env";
import { createTestDatabase, type TestDatabase, testDialects } from "./support/databases";

describe.each(testDialects)("input validation on %s", (dialect) => {
  let env: Env;
  let db: TestDatabase;

  async function send(method: string, path: string, body: string | undefined, headers: Record<string, string> = {}) {
    const response = await worker.fetch(
      new Request(`http://pf.test${path}`, {
        method,
        headers: {
          "CF-Access-Authenticated-User-Email": "owner@example.com",
          "content-type": "application/json",
          ...headers,
        },
        body,
      }),
      env,
    );
    return { status: response.status, body: (await response.json().catch(() => null)) as any };
  }
  const api = (method: string, path: string, body?: unknown, headers?: Record<string, string>) =>
    send(method, path, body === undefined ? undefined : JSON.stringify(body), headers);
  const task = async () => (await db.get("SELECT * FROM tasks WHERE id = 'tsk_a'")) as Record<string, any>;

  beforeEach(async () => {
    db = await createTestDatabase(dialect);
    env = db.env;
    if ((await api("GET", "/api/me")).status !== 200) throw new Error("sign-in failed");
    await db.exec(`
    INSERT INTO projects (id, workspace_id, name, slug, key, last_task_number) VALUES ('prj_a', 'ws_demo', 'A', 'a', 'A', 1);
    INSERT INTO task_statuses (id, project_id, name, color, position, is_done, is_archived) VALUES
      ('todo', 'prj_a', 'Todo', '#64748b', 1, 0, 0);
    INSERT INTO tasks (id, project_id, title, status, number) VALUES ('tsk_a', 'prj_a', 'Write the spec', 'todo', 1);
  `);
  });

  it("answers a task update with a broken or wrong body with 400, and changes nothing", async () => {
    const cases: [string, number, string, Record<string, unknown>?][] = [
      ["{not json", 400, "invalid_json"],
      ["null", 400, "invalid_json"],
      ["[1]", 400, "invalid_json"],
      [JSON.stringify({ title: 1 }), 400, "invalid_task_field", { field: "title" }],
      [JSON.stringify({ title: "x".repeat(501) }), 400, "value_too_long", { field: "title" }],
      [JSON.stringify({ progress: "abc" }), 400, "invalid_progress"],
      [JSON.stringify({ progress: 150 }), 400, "invalid_progress"],
      [JSON.stringify({ dueOn: "tomorrow" }), 400, "invalid_date", { field: "dueOn" }],
      [JSON.stringify({ dueOn: "2026-02-30" }), 400, "invalid_date", { field: "dueOn" }],
      [JSON.stringify({ starts_on: "2026/01/01" }), 400, "invalid_date", { field: "startsOn" }],
      [JSON.stringify({ priority: "P0" }), 400, "invalid_priority"],
      [JSON.stringify({ tags: [1, 2] }), 400, "invalid_task_field", { field: "tags" }],
      [JSON.stringify({ categoryName: 5 }), 400, "invalid_task_field"],
    ];
    for (const [body, status, error, details] of cases) {
      const response = await send("PATCH", "/api/tasks/tsk_a", body);
      expect(response, body).toMatchObject({ status, body: { error, ...details } });
      // No internal message leaks out.
      expect(JSON.stringify(response.body), body).not.toMatch(/Cannot read|is not a function|constraint|SQL/i);
    }
    expect(await task()).toMatchObject({ title: "Write the spec", priority: "medium", due_on: null, version: 1 });
  });

  it("still takes good values, a date with a time as its date, and clears a date with null or an empty string", async () => {
    const saved = await api("PATCH", "/api/tasks/tsk_a", {
      title: "Spec",
      priority: "high",
      progress: 40,
      dueOn: "2026-12-23T00:00:00Z",
      startsOn: "2026-12-01",
      tags: ["docs"],
    });
    expect(saved).toMatchObject({
      status: 200,
      body: { title: "Spec", priority: "high", progress: 40, dueOn: "2026-12-23", startsOn: "2026-12-01" },
    });
    expect((await api("PATCH", "/api/tasks/tsk_a", { dueOn: null, startsOn: "" })).body).toMatchObject({
      dueOn: null,
      startsOn: null,
    });
  });

  it("refuses the same wrong values when creating a task, from REST and from a webhook alike", async () => {
    const rest = await api("POST", "/api/projects/prj_a/tasks", { title: "New", dueOn: "tomorrow" });
    expect(rest).toMatchObject({ status: 400, body: { error: "invalid_date", field: "dueOn" } });
    expect((await api("POST", "/api/projects/prj_a/tasks", { title: "New", priority: "P0" })).body).toMatchObject({
      error: "invalid_priority",
    });

    const endpoint = await api("POST", "/api/projects/prj_a/webhook-endpoints", { name: "Alerts" });
    const auth = { authorization: `Bearer ${endpoint.body.token}` };
    const hook = (body: string) => send("POST", `/api/webhooks/generic/${endpoint.body.id}`, body, auth);
    expect(await hook("{not json")).toMatchObject({ status: 400, body: { error: "invalid_json" } });
    expect(await hook("null")).toMatchObject({ status: 400, body: { error: "invalid_json" } });
    expect(await hook(JSON.stringify({ title: "x", dueDate: "tomorrow" }))).toMatchObject({
      status: 400,
      body: { error: "invalid_date", field: "dueOn" },
    });
    expect(await hook(JSON.stringify({ title: "x", priority: "P0" }))).toMatchObject({
      status: 400,
      body: { error: "invalid_priority" },
    });
    expect((await hook(JSON.stringify({ title: "Fine", dueDate: "2026-12-24" }))).status).toBe(202);
    expect(
      ((await db.all("SELECT title FROM tasks WHERE project_id = 'prj_a'")) as any[]).map((row) => row.title),
    ).toEqual(expect.arrayContaining(["Write the spec", "Fine"]));
    expect(((await db.all("SELECT id FROM tasks WHERE project_id = 'prj_a'")) as any[]).length).toBe(2);
  });

  it("holds tags and the categories and milestones a task names to their limits on every write", async () => {
    const tag = "t".repeat(50);
    const tooLong = [
      ["PATCH", "/api/tasks/tsk_a", { tags: [tag, `${tag}x`] }, "value_too_long"],
      ["PATCH", "/api/tasks/tsk_a", { tags: `ok, ${tag}x` }, "value_too_long"],
      ["POST", "/api/projects/prj_a/tasks", { title: "N", tags: [`${tag}x`] }, "value_too_long"],
      ["PATCH", "/api/projects/prj_a/tasks", { taskIds: ["tsk_a"], patch: { tags: [`${tag}x`] } }, "value_too_long"],
      ["POST", "/api/projects/prj_a/tasks", { title: "N", categoryName: "c".repeat(61) }, "category_name_too_long"],
      ["PATCH", "/api/tasks/tsk_a", { categoryName: "c".repeat(61) }, "category_name_too_long"],
      ["POST", "/api/projects/prj_a/tasks", { title: "N", milestoneName: "m".repeat(121) }, "milestone_name_too_long"],
      [
        "PATCH",
        "/api/projects/prj_a/tasks",
        { taskIds: ["tsk_a"], patch: { milestoneName: "m".repeat(121) } },
        "milestone_name_too_long",
      ],
    ] as const;
    for (const [method, path, body, error] of tooLong) {
      expect(await api(method, path, body), `${method} ${path} ${JSON.stringify(body).slice(0, 80)}`).toMatchObject({
        status: 400,
        body: { error },
      });
    }
    expect(await db.all("SELECT id FROM task_categories WHERE project_id = 'prj_a'")).toEqual([]);
    expect(await db.all("SELECT id FROM task_milestones WHERE project_id = 'prj_a'")).toEqual([]);
    expect(((await db.all("SELECT id FROM tasks WHERE project_id = 'prj_a'")) as any[]).length).toBe(1);
    expect((await task()).tags_json).not.toContain(tag);

    // At the limits it is fine; past twelve tags a task keeps the first twelve.
    const tags = Array.from({ length: 14 }, (_, index) => `${index}`.padEnd(50, "x"));
    const saved = await api("PATCH", "/api/tasks/tsk_a", {
      tags,
      categoryName: "c".repeat(60),
      milestoneName: "m".repeat(120),
    });
    expect(saved.status).toBe(200);
    expect(saved.body.tags).toEqual(tags.slice(0, 12));
    expect(await db.all("SELECT name FROM task_categories WHERE project_id = 'prj_a'")).toEqual([
      { name: "c".repeat(60) },
    ]);
    expect(await db.all("SELECT name FROM task_milestones WHERE project_id = 'prj_a'")).toEqual([
      { name: "m".repeat(120) },
    ]);
  });

  it("answers other bodies of the wrong shape with 400, not 500", async () => {
    const probes: [string, string, unknown][] = [
      ["POST", "/api/tasks/tsk_a/comments", { body: 5 }],
      ["POST", "/api/projects/prj_a/wiki", { title: 5, body: "x" }],
      ["POST", "/api/workspaces/ws_demo/projects", { name: 5 }],
      ["PATCH", "/api/projects/prj_a", { dueOn: "soon" }],
      ["POST", "/api/projects/prj_a/milestones", { name: "M", dueOn: "soon" }],
    ];
    const results = [];
    for (const [method, path, body] of probes) {
      const response = await api(method, path, body);
      results.push(`${method} ${path} ${response.status} ${JSON.stringify(response.body)}`);
    }
    expect(results.filter((line) => !line.includes(" 400 "))).toEqual([]);
  });

  it("stores a wiki slug only as letters, digits and hyphens, whatever is sent", async () => {
    const created = await api("POST", "/api/projects/prj_a/wiki", {
      title: ".",
      slug: "../../../../Documents/notes/README",
    });
    expect(created.status).toBeLessThan(300);
    const updated = await api("PATCH", `/api/wiki/${created.body.id}`, { slug: "..\\..\\evil", bodyMarkdown: "x" });
    expect(updated.status).toBeLessThan(300);
    const fromTitle = await api("POST", "/api/projects/prj_a/wiki", { title: ".." });
    const slugs = (await db.all<{ slug: string }>("SELECT slug FROM wiki_pages WHERE project_id = 'prj_a'")).map(
      (row) => row.slug,
    );
    expect(fromTitle.status).toBeLessThan(300);
    expect(slugs).toHaveLength(2);
    for (const slug of slugs) expect(slug).toMatch(/^[a-z0-9-]+$/);
    expect(slugs).toContain("evil");
  });
});
