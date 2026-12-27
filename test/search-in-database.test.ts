import { beforeEach, describe, expect, it } from "vitest";
import worker from "../packages/cloudflare/src";
import type { Env } from "../packages/cloudflare/src/infrastructure/cloudflare/env";
import { createTestDatabase, type TestDatabase, testDialects } from "./support/databases";

/** The results each search should give, the same on both databases. */
const titles = [
  "Deploy API",
  "deploy docs",
  "Café menu",
  "café notes",
  "100% done",
  "1000 rows",
  "snake_case name",
  "snakeXcase name",
  "back\\slash path",
  "デプロイ手順",
  "ﾃﾞﾌﾟﾛｲ (half width)",
];

describe.each(testDialects)("searching in the database on %s", (dialect) => {
  let env: Env;
  let db: TestDatabase;
  const owner = { "CF-Access-Authenticated-User-Email": "owner@example.com" };

  async function api(method: string, path: string, body?: unknown) {
    const response = await worker.fetch(
      new Request(`http://pf.test${path}`, {
        method,
        headers: { ...owner, ...(body ? { "content-type": "application/json" } : {}) },
        body: body ? JSON.stringify(body) : undefined,
      }),
      env,
    );
    return { status: response.status, body: (await response.json().catch(() => null)) as any };
  }

  let token = "";
  async function tool(name: string, args: Record<string, unknown>) {
    const response = await worker.fetch(
      new Request("http://pf.test/mcp", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          accept: "application/json, text/event-stream",
          "mcp-protocol-version": "2025-06-18",
          authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } }),
      }),
      env,
    );
    return ((await response.json()) as any).result;
  }
  const taskTitles = async (args: Record<string, unknown>) =>
    ((await tool("projectflare.tasks.list", { projectId: "prj_s", ...args })).structuredContent.items as any[]).map(
      (task) => task.title,
    );

  beforeEach(async () => {
    db = await createTestDatabase(dialect);
    env = db.env;
    if ((await api("GET", "/api/me")).status !== 200) throw new Error("sign-in failed");
    await db.exec(`
      INSERT INTO projects (id, workspace_id, name, slug) VALUES ('prj_s', 'ws_demo', 'S', 's');
      INSERT INTO task_statuses (id, project_id, name, color, position, is_done, is_archived) VALUES
        ('todo', 'prj_s', 'Todo', '#64748b', 1, 0, 0), ('done', 'prj_s', 'Done', '#16a34a', 2, 1, 0);
    `);
    // Made in this order, a second apart, with no due dates: the list's order is the order made.
    for (const [index, title] of titles.entries()) {
      await db.exec(
        `INSERT INTO tasks (id, project_id, title, description, status, created_at) VALUES ('tsk_${String(index).padStart(2, "0")}', 'prj_s', '${title.replace(/'/g, "''")}', ${index === 0 ? "'Ships the GATEWAY'" : "NULL"}, 'todo', '2026-12-01T00:00:${String(index).padStart(2, "0")}Z')`,
      );
    }
    const created = await api("POST", "/api/workspaces/ws_demo/api-tokens", { name: "agent", accessLevel: "read" });
    token = created.body.token;
  });

  it("matches A–Z in any case, other letters as written, and % _ \\ as themselves", async () => {
    expect(await taskTitles({ query: "DEPLOY" })).toEqual(["Deploy API", "deploy docs"]);
    expect(await taskTitles({ query: "gateway" })).toEqual(["Deploy API"]);
    expect(await taskTitles({ query: "café" })).toEqual(["Café menu", "café notes"]);
    expect(await taskTitles({ query: "CAFÉ" })).toEqual([]);
    expect(await taskTitles({ query: "0%" })).toEqual(["100% done"]);
    expect(await taskTitles({ query: "e_c" })).toEqual(["snake_case name"]);
    expect(await taskTitles({ query: "\\s" })).toEqual(["back\\slash path"]);
    expect(await taskTitles({ query: "デプロイ" })).toEqual(["デプロイ手順"]);
    expect(await taskTitles({ query: "ﾃﾞﾌﾟﾛｲ" })).toEqual(["ﾃﾞﾌﾟﾛｲ (half width)"]);
  });

  it("goes through every match a page at a time, the text answer staying a list", async () => {
    const first = await tool("projectflare.tasks.list", { projectId: "prj_s", limit: 4 });
    expect(JSON.parse(first.content[0].text)).toHaveLength(4);
    expect(first.structuredContent).toMatchObject({ hasMore: true, nextCursor: expect.any(String) });
    const seen: string[] = first.structuredContent.items.map((task: any) => task.title);
    let cursor = first.structuredContent.nextCursor;
    while (cursor) {
      const next = (await tool("projectflare.tasks.list", { projectId: "prj_s", limit: 4, cursor })).structuredContent;
      seen.push(...next.items.map((task: any) => task.title));
      expect(next.nextCursor === null).toBe(!next.hasMore);
      cursor = next.nextCursor;
    }
    expect(seen).toEqual(titles);
  });

  it("filters by status, assignee and due date, and refuses a cursor it did not make", async () => {
    await db.exec(`
      UPDATE tasks SET status = 'done' WHERE id = 'tsk_01';
      UPDATE tasks SET due_on = '2027-01-10' WHERE id IN ('tsk_00', 'tsk_02');
      UPDATE tasks SET due_on = '2027-03-01' WHERE id = 'tsk_03';
    `);
    expect(await taskTitles({ status: "done" })).toEqual(["deploy docs"]);
    expect(await taskTitles({ dueBefore: "2027-01-31" })).toEqual(["Deploy API", "Café menu"]);
    expect(await taskTitles({ assigneeUserId: "nobody" })).toEqual([]);
    const refused = await tool("projectflare.tasks.list", { projectId: "prj_s", cursor: "not-a-cursor" });
    expect(refused.structuredContent.error).toMatchObject({ code: "invalid_cursor", status: 400 });
  });

  it("searches wiki pages in the database, with excerpts and pages of results", async () => {
    const long = `${"あ".repeat(250)}`;
    for (const [title, body] of [
      ["Runbook", "Restart the API"],
      ["Notes", `100% sure: ${long}`],
      ["Glossary", "snake_case means words_with_underscores"],
    ]) {
      expect((await api("POST", "/api/projects/prj_s/wiki", { title, bodyMarkdown: body })).status).toBe(201);
    }
    const found = await tool("projectflare.wiki.list", { projectId: "prj_s", query: "100%" });
    expect(found.structuredContent.items).toEqual([expect.objectContaining({ title: "Notes" })]);
    expect(found.structuredContent.items[0].excerpt).toBe(`100% sure: ${long}`.slice(0, 200));
    expect(found.structuredContent.items[0]).not.toHaveProperty("body_markdown");
    expect(
      (await tool("projectflare.wiki.list", { projectId: "prj_s", query: "RESTART" })).structuredContent.items,
    ).toEqual([expect.objectContaining({ title: "Runbook" })]);

    const first = (await tool("projectflare.wiki.list", { projectId: "prj_s", limit: 2 })).structuredContent;
    expect(first.items).toHaveLength(2);
    const rest = (await tool("projectflare.wiki.list", { projectId: "prj_s", limit: 2, cursor: first.nextCursor }))
      .structuredContent;
    expect(rest).toMatchObject({ hasMore: false, nextCursor: null });
    const all = (await api("GET", "/api/projects/prj_s/wiki")).body.map((page: any) => page.title);
    expect([...first.items, ...rest.items].map((page: any) => page.title)).toEqual(all);
  });

  it("lists wiki pages without bodies, whether or not ?fields=summary is sent", async () => {
    await api("POST", "/api/projects/prj_s/wiki", { title: "Runbook", bodyMarkdown: "Restart the API" });
    const listed = await api("GET", "/api/projects/prj_s/wiki");
    expect(listed.body).toEqual([expect.objectContaining({ title: "Runbook", revision: 1 })]);
    expect(listed.body[0]).not.toHaveProperty("bodyMarkdown");
    const summary = await api("GET", "/api/projects/prj_s/wiki?fields=summary");
    expect(summary.body).toEqual(listed.body);
    expect((await api("GET", `/api/wiki/${listed.body[0].id}`)).body).toMatchObject({
      bodyMarkdown: "Restart the API",
    });
  });

  it("searches tasks with the start of each description, never the whole one", async () => {
    const long = `${"説".repeat(150)}${"x".repeat(150)}`;
    await db.exec(`UPDATE tasks SET description = '${long}' WHERE id = 'tsk_00'`);
    const found = (await tool("projectflare.tasks.list", { projectId: "prj_s", query: "Deploy API" })).structuredContent
      .items;
    expect(found).toEqual([expect.objectContaining({ id: "tsk_00", description: null })]);
    expect(found[0].description_excerpt).toBe(long.slice(0, 200));
    expect(found[0].description_excerpt).toHaveLength(200);
    // Still found by text past the excerpt, and the whole description comes with tasks.get.
    expect(
      (await tool("projectflare.tasks.list", { projectId: "prj_s", query: "xxxxx" })).structuredContent.items,
    ).toEqual([expect.objectContaining({ id: "tsk_00" })]);
    const whole = (await tool("projectflare.tasks.get", { taskId: "tsk_00" })).structuredContent;
    expect(whole).toMatchObject({ id: "tsk_00", description: long });
    // A task without a description has no excerpt.
    const other = (await tool("projectflare.tasks.list", { projectId: "prj_s", query: "deploy docs" }))
      .structuredContent.items;
    expect(other).toEqual([expect.objectContaining({ description: null, description_excerpt: null })]);
  });

  it("does not read descriptions for the list across projects", async () => {
    const listed = await api("GET", "/api/workspaces/ws_demo/tasks?assignee=any&status=all");
    const first = listed.body.tasks.find((task: any) => task.id === "tsk_00");
    expect(first).toMatchObject({ title: "Deploy API", description: null });
  });
});
