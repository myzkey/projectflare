import { beforeEach, describe, expect, it } from "vitest";
import worker from "../packages/cloudflare/src";
import type { Env } from "../packages/cloudflare/src/infrastructure/cloudflare/env";
import { forgetInstanceSettings } from "../packages/cloudflare/src/infrastructure/database/repositories/instance-settings-repository";
import { projectFlareMcpTools } from "../packages/core/src/mcp-api";
import { createTestDatabase, type TestDatabase, testDialects } from "./support/databases";

/** Every tool and the access it needs: a tool added, removed or given another access shows here. */
const toolAccess = {
  "projectflare.ai_activity.publish": "report",
  "projectflare.projects.list": "read",
  "projectflare.projects.get": "read",
  "projectflare.tasks.list": "read",
  "projectflare.tasks.get": "read",
  "projectflare.tasks.create": "write",
  "projectflare.tasks.update": "write",
  "projectflare.tasks.set_status": "write",
  "projectflare.tasks.assign": "write",
  "projectflare.tasks.set_due": "write",
  "projectflare.comments.list": "read",
  "projectflare.comments.create": "write",
  "projectflare.wiki.list": "read",
  "projectflare.wiki.get": "read",
  "projectflare.wiki.create": "write",
  "projectflare.wiki.update": "write",
  "projectflare.dependencies.list": "read",
  "projectflare.notifications.send": "write",
} as const;
const toolsWith = (...access: string[]) =>
  Object.entries(toolAccess)
    .filter(([, needs]) => access.includes(needs))
    .map(([name]) => name);

describe("the MCP tools", () => {
  it("are exactly these, each with the access it needs", () => {
    expect(Object.fromEntries(projectFlareMcpTools.map((tool) => [tool.name, tool.access]))).toEqual(toolAccess);
    expect(projectFlareMcpTools.map((tool) => tool.name)).toEqual(Object.keys(toolAccess));
  });
});

describe.each(testDialects)("on %s", (dialect) => {
  let env: Env;
  let db: TestDatabase;

  const owner = { "CF-Access-Authenticated-User-Email": "owner@example.com" };

  async function api(method: string, path: string, body?: unknown, headers: Record<string, string> = owner) {
    const response = await worker.fetch(
      new Request(`http://pf.test${path}`, {
        method,
        headers: { ...headers, ...(body ? { "content-type": "application/json" } : {}) },
        body: body ? JSON.stringify(body) : undefined,
      }),
      env,
    );
    return { status: response.status, body: (await response.json().catch(() => null)) as any };
  }

  async function mcp(token: string | null, message: unknown, headers: Record<string, string> = {}) {
    const response = await worker.fetch(
      new Request("http://pf.test/mcp", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          accept: "application/json, text/event-stream",
          "mcp-protocol-version": "2025-06-18",
          ...(token ? { authorization: `Bearer ${token}` } : {}),
          ...headers,
        },
        body: JSON.stringify(message),
      }),
      env,
    );
    const text = await response.text();
    return { status: response.status, headers: response.headers, body: text ? (JSON.parse(text) as any) : null };
  }

  const call = (token: string, name: string, args: Record<string, unknown>, id = 1) =>
    mcp(token, { jsonrpc: "2.0", id, method: "tools/call", params: { name, arguments: args } });

  async function createToken(input: Record<string, unknown>) {
    const created = await api("POST", "/api/workspaces/ws_demo/api-tokens", { name: "agent", ...input });
    if (created.status !== 201) throw new Error(`token not created: ${JSON.stringify(created.body)}`);
    return created.body as { token: string; apiToken: { id: string } };
  }

  /** Everything of prj_b a tool could change, to compare before and after. */
  const snapshotOfProjectB = async () => ({
    tasks: await db.all("SELECT * FROM tasks WHERE project_id = 'prj_b' ORDER BY id"),
    comments: await db.all("SELECT id, body FROM task_comments ORDER BY id"),
    pages: await db.all("SELECT id, title, body_markdown FROM wiki_pages ORDER BY id"),
    notifications: await db.get("SELECT COUNT(*) AS n FROM notifications"),
    sessions: await db.get("SELECT COUNT(*) AS n FROM ai_sessions WHERE project_id = 'prj_b'"),
  });

  beforeEach(async () => {
    db = await createTestDatabase(dialect);
    env = db.env;
    // The first person to sign in owns the organization.
    if ((await api("GET", "/api/me")).status !== 200) throw new Error("sign-in failed");
    await db.exec(`
    INSERT INTO projects (id, workspace_id, name, slug) VALUES ('prj_a', 'ws_demo', 'A', 'a'), ('prj_b', 'ws_demo', 'B', 'b');
    INSERT INTO task_statuses (id, project_id, name, color, position, is_done, is_archived)
      SELECT s.id, p.id, s.name, '#64748b', s.position, s.is_done, 0
      FROM projects p, (SELECT 'todo' AS id, 'Todo' AS name, 1 AS position, 0 AS is_done
                        UNION ALL SELECT 'done', 'Done', 4, 1) s
      WHERE p.id IN ('prj_a', 'prj_b');
    INSERT INTO tasks (id, project_id, title, status) VALUES ('tsk_a', 'prj_a', 'Write the spec', 'todo'), ('tsk_b', 'prj_b', 'Secret B', 'todo');
  `);
  });

  describe("API tokens", () => {
    it("shows the token once and stores only its hash", async () => {
      const { token, apiToken } = await createToken({ accessLevel: "write" });
      expect(token).toMatch(/^pft_[0-9a-f]{48}$/);
      const stored = await db.get("SELECT * FROM api_tokens WHERE id = ?", apiToken.id);
      expect(JSON.stringify(stored)).not.toContain(token);
      const listed = await api("GET", "/api/workspaces/ws_demo/api-tokens");
      expect(JSON.stringify(listed.body)).not.toContain(token);
    });

    it("refuses projects that are no list of ids, and an expiry that is no whole number of days within a year", async () => {
      const create = (input: Record<string, unknown>) =>
        api("POST", "/api/workspaces/ws_demo/api-tokens", { name: "x", ...input });
      const tooMany = Array.from({ length: 101 }, (_unused, index) => `prj_${index}`);
      for (const projectIds of ["prj_a", [], [1], ["prj_a", ""], ["  "], { 0: "prj_a" }, tooMany]) {
        expect(await create({ projectIds }), JSON.stringify(projectIds).slice(0, 40)).toEqual({
          status: 400,
          body: { error: "invalid_token_projects" },
        });
      }
      for (const expiresInDays of [0, -1, 366, 1.5, "30"]) {
        expect(await create({ expiresInDays }), JSON.stringify(expiresInDays)).toEqual({
          status: 400,
          body: { error: "invalid_token_expiry" },
        });
      }
      expect(await db.get("SELECT COUNT(*) AS n FROM api_tokens")).toEqual({ n: 0 });
      // The bounds themselves are taken: one day and a year; null is the default, for the days and for the projects.
      for (const input of [
        { expiresInDays: 1 },
        { expiresInDays: 365 },
        { expiresInDays: null },
        { projectIds: null },
        { projectIds: ["prj_a"] },
      ]) {
        expect((await create(input)).status, JSON.stringify(input)).toBe(201);
      }
    });

    it("refuses a project the user cannot open and an expiry beyond a year", async () => {
      expect(
        (await api("POST", "/api/workspaces/ws_demo/api-tokens", { name: "x", projectIds: ["prj_zzz"] })).status,
      ).toBe(404);
      expect((await api("POST", "/api/workspaces/ws_demo/api-tokens", { name: "x", expiresInDays: 400 })).status).toBe(
        400,
      );
    });
  });

  describe("Remote MCP", () => {
    it("initializes, lists tools and answers notifications with 202", async () => {
      const { token } = await createToken({ accessLevel: "read" });
      const init = await mcp(token, {
        jsonrpc: "2.0",
        id: 1,
        method: "initialize",
        params: { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "test", version: "1" } },
      });
      expect(init.body.result).toMatchObject({ protocolVersion: "2025-06-18", capabilities: { tools: {} } });

      expect((await mcp(token, { jsonrpc: "2.0", method: "notifications/initialized" })).status).toBe(202);

      const tools = await mcp(token, { jsonrpc: "2.0", id: 2, method: "tools/list" });
      const names = tools.body.result.tools.map((tool: { name: string }) => tool.name);
      expect(names).toContain("projectflare.tasks.list");
      // A read-only token does not even see write tools.
      expect(names).not.toContain("projectflare.tasks.create");
    });

    it("refuses requests without a valid token, with WWW-Authenticate", async () => {
      const missing = await mcp(null, { jsonrpc: "2.0", id: 1, method: "tools/list" });
      expect(missing.status).toBe(401);
      expect(missing.headers.get("www-authenticate")).toContain("Bearer");

      const wrong = await mcp("pft_nope", { jsonrpc: "2.0", id: 1, method: "tools/list" });
      expect(wrong.status).toBe(401);
      expect(wrong.headers.get("www-authenticate")).toContain('error="invalid_token"');
    });

    it("stops working once revoked or expired", async () => {
      const { token, apiToken } = await createToken({ accessLevel: "read" });
      expect((await mcp(token, { jsonrpc: "2.0", id: 1, method: "ping" })).status).toBe(200);
      expect((await api("DELETE", `/api/api-tokens/${apiToken.id}`)).status).toBe(200);
      expect((await mcp(token, { jsonrpc: "2.0", id: 1, method: "ping" })).body.error.message).toBe("token_revoked");

      const second = await createToken({ accessLevel: "read" });
      await db.exec(`UPDATE api_tokens SET expires_at = '2000-01-01T00:00:00.000Z' WHERE id = '${second.apiToken.id}'`);
      expect((await mcp(second.token, { jsonrpc: "2.0", id: 1, method: "ping" })).body.error.message).toBe(
        "token_expired",
      );
    });

    it("stops working when its user leaves the organization", async () => {
      const { token } = await createToken({ accessLevel: "read" });
      await db.exec("DELETE FROM workspace_members");
      expect((await mcp(token, { jsonrpc: "2.0", id: 1, method: "ping" })).status).toBe(401);
    });

    it("keeps a read-only token from writing", async () => {
      const { token } = await createToken({ accessLevel: "read" });
      const result = await call(token, "projectflare.tasks.create", { projectId: "prj_a", title: "No" });
      expect(result.body.result).toMatchObject({
        isError: true,
        structuredContent: { error: { code: "token_read_only" } },
      });
      expect(await db.get("SELECT COUNT(*) AS n FROM tasks WHERE title = 'No'")).toEqual({ n: 0 });
    });

    it("shows a project's statuses with their flags in snake_case, the review flag among them", async () => {
      await db.exec(
        "INSERT INTO task_statuses (id, project_id, name, color, position, is_review) VALUES ('st_check', 'prj_a', 'Checking', '#d97706', 2, 1)",
      );
      const { token } = await createToken({ accessLevel: "read" });
      const project = await call(token, "projectflare.projects.get", { projectId: "prj_a" });
      const statuses = project.body.result.structuredContent.statuses as Record<string, unknown>[];
      expect(
        statuses.map(({ id, is_done, is_archived, is_review }) => ({ id, is_done, is_archived, is_review })),
      ).toEqual([
        { id: "todo", is_done: 0, is_archived: 0, is_review: 0 },
        { id: "st_check", is_done: 0, is_archived: 0, is_review: 1 },
        { id: "done", is_done: 1, is_archived: 0, is_review: 0 },
      ]);
    });

    it("keeps a token limited to one project out of the others", async () => {
      const { token } = await createToken({ accessLevel: "write", projectIds: ["prj_a"] });
      const projects = await call(token, "projectflare.projects.list", {});
      expect(projects.body.result.structuredContent.items.map((p: { id: string }) => p.id)).toEqual(["prj_a"]);

      const other = await call(token, "projectflare.tasks.list", { projectId: "prj_b" });
      expect(other.body.result).toMatchObject({ isError: true, structuredContent: { error: { status: 404 } } });
      const otherTask = await call(token, "projectflare.tasks.update", { taskId: "tsk_b", title: "Owned" });
      expect(otherTask.body.result.isError).toBe(true);
      expect(await db.get("SELECT title FROM tasks WHERE id = 'tsk_b'")).toEqual({ title: "Secret B" });
    });

    it("lists to each kind of token exactly the tools it may call", async () => {
      const listed = async (input: Record<string, unknown>) => {
        const { token } = await createToken(input);
        const tools = await mcp(token, { jsonrpc: "2.0", id: 1, method: "tools/list" });
        return tools.body.result.tools.map((tool: { name: string }) => tool.name);
      };
      expect(await listed({ accessLevel: "read" })).toEqual(toolsWith("read"));
      expect(await listed({ accessLevel: "write" })).toEqual(toolsWith("read", "write"));
      expect(await listed({ purpose: "ai_activity", projectIds: ["prj_a"] })).toEqual(toolsWith("report"));
    });

    it("refuses every tool on another project's ids to a token limited to one project", async () => {
      await db.exec(`
      INSERT INTO wiki_pages (id, project_id, title, slug, body_markdown) VALUES ('wp_b', 'prj_b', 'Hidden', 'hidden', 'No');
      INSERT INTO task_comments (id, task_id, author_user_id, body, created_at, updated_at) VALUES
        ('c_b', 'tsk_b', NULL, 'Hidden comment', '2026-12-01T00:00:01.000Z', '2026-12-01T00:00:01.000Z');
      INSERT INTO project_ai_activity_settings (project_id, enabled) VALUES ('prj_a', 1), ('prj_b', 1);
    `);
      const report = {
        schemaVersion: 1,
        projectId: "prj_b",
        session: {
          clientSessionId: "s1",
          tool: "claude_code",
          state: "active",
          sequence: 1,
          startedAt: new Date(Date.now() - 60_000).toISOString(),
        },
      };
      // What each tool is asked, naming only things of prj_b; several for a tool that takes more than one id.
      const calls: Record<keyof typeof toolAccess, Record<string, unknown>[]> = {
        "projectflare.ai_activity.publish": [report],
        "projectflare.projects.list": [],
        "projectflare.projects.get": [{ projectId: "prj_b" }],
        "projectflare.tasks.list": [{ projectId: "prj_b" }],
        "projectflare.tasks.get": [{ taskId: "tsk_b" }],
        "projectflare.tasks.create": [{ projectId: "prj_b", title: "Owned" }],
        "projectflare.tasks.update": [{ taskId: "tsk_b", title: "Owned" }],
        "projectflare.tasks.set_status": [{ taskId: "tsk_b", status: "done" }],
        "projectflare.tasks.assign": [{ taskId: "tsk_b", assigneeUserId: null }],
        "projectflare.tasks.set_due": [{ taskId: "tsk_b", dueOn: "2027-01-31" }],
        "projectflare.comments.list": [{ taskId: "tsk_b" }],
        "projectflare.comments.create": [{ taskId: "tsk_b", body: "Owned" }],
        "projectflare.wiki.list": [{ projectId: "prj_b" }],
        "projectflare.wiki.get": [{ pageId: "wp_b" }],
        "projectflare.wiki.create": [{ projectId: "prj_b", title: "Owned" }],
        "projectflare.wiki.update": [{ pageId: "wp_b", title: "Owned" }],
        "projectflare.dependencies.list": [{ taskId: "tsk_b" }, { projectId: "prj_b" }],
        "projectflare.notifications.send": [{ projectId: "prj_b", title: "Owned", body: "Owned" }],
      };
      expect(Object.keys(calls)).toEqual(projectFlareMcpTools.map((tool) => tool.name));

      const before = await snapshotOfProjectB();
      const general = await createToken({ accessLevel: "write", projectIds: ["prj_a"] });
      const recording = await createToken({ purpose: "ai_activity", projectIds: ["prj_a"] });
      for (const [name, asked] of Object.entries(calls)) {
        const { token } = toolAccess[name as keyof typeof toolAccess] === "report" ? recording : general;
        for (const args of asked) {
          const answer = (await call(token, name, args)).body.result;
          expect(answer, `${name} ${JSON.stringify(args)}`).toMatchObject({
            isError: true,
            structuredContent: { error: { status: 404 } },
          });
          // Nothing of the other project comes back in the refusal.
          expect(JSON.stringify(answer)).not.toMatch(/Secret B|Hidden/);
        }
      }
      // The same report to the project the recording token names is taken: it was refused for the project alone.
      const reported = await call(recording.token, "projectflare.ai_activity.publish", {
        ...report,
        projectId: "prj_a",
      });
      expect(reported.body.result.isError).toBe(false);
      // A thing of the token's project is not hung under one of the other project either.
      for (const [name, args, code] of [
        [
          "projectflare.tasks.create",
          { projectId: "prj_a", title: "Child", parentTaskId: "tsk_b" },
          "parent_task_not_found",
        ],
        [
          "projectflare.wiki.create",
          { projectId: "prj_a", title: "Child", parentPageId: "wp_b" },
          "wiki_parent_not_found",
        ],
      ] as const) {
        const answer = (await call(general.token, name, args)).body.result;
        // As for a parent that is not there.
        expect(answer.structuredContent, name).toEqual({ error: { code, status: 400 } });
      }
      expect(await db.get("SELECT COUNT(*) AS n FROM tasks WHERE title = 'Child'")).toEqual({ n: 0 });
      expect(await db.get("SELECT COUNT(*) AS n FROM wiki_pages WHERE title = 'Child'")).toEqual({ n: 0 });
      // The one tool that names no id lists only what the token reaches.
      const projects = await call(general.token, "projectflare.projects.list", { workspaceId: "ws_demo" });
      expect(projects.body.result.structuredContent.items.map((p: { id: string }) => p.id)).toEqual(["prj_a"]);
      expect(await snapshotOfProjectB()).toEqual(before);
    });

    it("never gives more than the user's own role", async () => {
      await db.exec(`
      INSERT INTO users (id, email, name) VALUES ('usr_v', 'viewer@example.com', 'Viewer');
      INSERT INTO workspace_members (workspace_id, user_id, role) VALUES ('ws_demo', 'usr_v', 'member');
      INSERT INTO project_members (project_id, user_id, role) VALUES ('prj_a', 'usr_v', 'viewer');
    `);
      const viewer = { "CF-Access-Authenticated-User-Email": "viewer@example.com" };
      const created = await api(
        "POST",
        "/api/workspaces/ws_demo/api-tokens",
        { name: "v", accessLevel: "write" },
        viewer,
      );
      const token = created.body.token as string;
      await db.exec(
        "INSERT INTO wiki_pages (id, project_id, title, slug, body_markdown) VALUES ('wp_a', 'prj_a', 'Guide', 'guide', 'Hello')",
      );
      // A viewer's write token lists the write tools, but every one of them is refused, as the app refuses a viewer.
      const writes: Record<string, Record<string, unknown>> = {
        "projectflare.tasks.create": { projectId: "prj_a", title: "x" },
        "projectflare.tasks.update": { taskId: "tsk_a", title: "x" },
        "projectflare.tasks.set_status": { taskId: "tsk_a", status: "done" },
        "projectflare.tasks.assign": { taskId: "tsk_a", assigneeUserId: "usr_v" },
        "projectflare.tasks.set_due": { taskId: "tsk_a", dueOn: "2027-01-31" },
        "projectflare.comments.create": { taskId: "tsk_a", body: "x" },
        "projectflare.wiki.create": { projectId: "prj_a", title: "x" },
        "projectflare.wiki.update": { pageId: "wp_a", title: "x" },
        "projectflare.notifications.send": { projectId: "prj_a", title: "x", body: "x" },
      };
      expect(Object.keys(writes)).toEqual(toolsWith("write"));
      const stored = async () => ({
        tasks: await db.all("SELECT * FROM tasks ORDER BY id"),
        pages: await db.all("SELECT id, title FROM wiki_pages ORDER BY id"),
        comments: await db.get("SELECT COUNT(*) AS n FROM task_comments"),
        notifications: await db.get("SELECT COUNT(*) AS n FROM notifications"),
      });
      const before = await stored();
      for (const [name, args] of Object.entries(writes)) {
        const result = await call(token, name, args);
        expect(result.body.result.structuredContent.error, name).toEqual({ code: "forbidden", status: 403 });
      }
      expect(await stored()).toEqual(before);
      // What the viewer may read, the token reads; a project they are not in stays out of sight.
      const read = await call(token, "projectflare.tasks.get", { taskId: "tsk_a" });
      expect(read.body.result.isError).toBe(false);
      const projects = await call(token, "projectflare.projects.list", {});
      expect(projects.body.result.structuredContent.items.map((p: { id: string }) => p.id)).toEqual(["prj_a"]);
      const hidden = await call(token, "projectflare.tasks.update", { taskId: "tsk_b", title: "x" });
      expect(hidden.body.result.structuredContent.error).toMatchObject({ status: 404 });
    });

    it("creates, searches and changes tasks through the same use cases as the REST API, and audits writes", async () => {
      const { token, apiToken } = await createToken({ accessLevel: "write" });
      const created = await call(token, "projectflare.tasks.create", {
        projectId: "prj_a",
        title: "From agent",
        priority: "high",
      });
      expect(created.body.result.isError).toBe(false);
      const taskId = created.body.result.structuredContent.id;

      await call(token, "projectflare.tasks.set_status", { taskId, status: "done" });
      await call(token, "projectflare.tasks.set_due", { taskId, dueOn: "2027-01-31" });
      const found = await call(token, "projectflare.tasks.list", { projectId: "prj_a", query: "agent" });
      expect(found.body.result.structuredContent.items).toEqual([
        expect.objectContaining({ id: taskId, status: "done", progress: 100, due_on: "2027-01-31", source: "mcp" }),
      ]);

      await call(token, "projectflare.comments.create", { taskId, body: "Done by the agent." });
      const comments = await call(token, "projectflare.comments.list", { taskId });
      expect(comments.body.result.structuredContent.items[0]).toMatchObject({ body: "Done by the agent." });

      const audit = await db.all(
        "SELECT action, source, token_id, outcome, tool_name FROM audit_logs WHERE source = 'mcp' ORDER BY action",
      );
      // Written within the same second: compared without order.
      expect(audit).toHaveLength(4);
      expect(audit).toEqual(
        expect.arrayContaining([
          expect.objectContaining({ action: "tasks.create", token_id: apiToken.id, outcome: "success" }),
          expect.objectContaining({ action: "tasks.set_status" }),
          expect.objectContaining({ action: "tasks.set_due" }),
          expect.objectContaining({ action: "comments.create" }),
        ]),
      );
    });

    it("pages a task's comments by cursor, newest first, as REST pages them by before", async () => {
      await db.exec(`
      INSERT INTO task_comments (id, task_id, author_user_id, body, created_at, updated_at) VALUES
        ('c1', 'tsk_a', NULL, 'one', '2026-12-01T00:00:01.000Z', '2026-12-01T00:00:01.000Z'),
        ('c2', 'tsk_a', NULL, 'two', '2026-12-01T00:00:02.000Z', '2026-12-01T00:00:02.000Z'),
        ('c3', 'tsk_a', NULL, 'three', '2026-12-01T00:00:02.000Z', '2026-12-01T00:00:02.000Z');
    `);
      const { token } = await createToken({ accessLevel: "read" });
      const page = async (args: Record<string, unknown>) =>
        (await call(token, "projectflare.comments.list", { taskId: "tsk_a", ...args })).body.result;
      const first = await page({ limit: 2 });
      expect(first.structuredContent).toMatchObject({ hasMore: true, nextCursor: expect.any(String) });
      expect(first.structuredContent.items.map((comment: { id: string }) => comment.id)).toEqual(["c3", "c2"]);
      expect(JSON.parse(first.content[0].text)).toEqual(first.structuredContent.items);
      const second = await page({ limit: 2, cursor: first.structuredContent.nextCursor });
      expect(second.structuredContent).toMatchObject({ hasMore: false, nextCursor: null });
      expect(second.structuredContent.items.map((comment: { id: string }) => comment.id)).toEqual(["c1"]);
      expect((await page({})).structuredContent.items).toHaveLength(3);
      expect((await page({ cursor: "nope" })).structuredContent.error).toMatchObject({ code: "invalid_cursor" });
    });

    it("gets a task through the same use case as GET /api/tasks/:taskId", async () => {
      const { token } = await createToken({ accessLevel: "read" });
      const got = await call(token, "projectflare.tasks.get", { taskId: "tsk_a" });
      // The same task, in MCP's snake_case keys (REST answers camelCase).
      const rest = (await api("GET", "/api/tasks/tsk_a")).body;
      expect(got.body.result.structuredContent).toMatchObject({
        id: rest.id,
        title: rest.title,
        project_id: rest.projectId,
        created_at: rest.createdAt,
      });
      const missing = await call(token, "projectflare.tasks.get", { taskId: "tsk_missing" });
      expect(missing.body.result.structuredContent.error).toMatchObject({ status: 404 });
    });

    it("audits write calls refused before they run, but not reads or unknown tools", async () => {
      const read = await createToken({ accessLevel: "read" });
      const write = await createToken({ accessLevel: "write" });
      await call(read.token, "projectflare.tasks.update", { taskId: "tsk_a", title: "No" });
      await call(write.token, "projectflare.tasks.create", { projectId: "prj_a" });
      await call(write.token, "projectflare.wiki.update", { pageId: "pg", ["x".repeat(500)]: 1 });
      await call(write.token, "projectflare.tasks.get", { taskId: "tsk_a", sql: "DROP" });
      await call(write.token, "projectflare.nope", {});
      const audit = (
        await db.all<{ action: string; token_id: string; outcome: string; target_id: string; metadata_json: string }>(
          "SELECT action, token_id, outcome, target_id, metadata_json FROM audit_logs WHERE source = 'mcp'",
        )
      ).map((row) => ({ ...row, metadata: JSON.parse(row.metadata_json) }));
      expect(audit).toHaveLength(3);
      expect(audit).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            action: "tasks.update",
            token_id: read.apiToken.id,
            outcome: "failure",
            target_id: "tsk_a",
            metadata: { arguments: ["taskId", "title"], error: "token_read_only" },
          }),
          expect.objectContaining({
            action: "tasks.create",
            token_id: write.apiToken.id,
            outcome: "failure",
            metadata: { arguments: ["projectId"], error: "missing_argument:title" },
          }),
          expect.objectContaining({ action: "wiki.update", outcome: "failure", target_id: "pg" }),
        ]),
      );
      const wiki = audit.find((row) => row.action === "wiki.update");
      expect(wiki?.metadata.arguments).toEqual(["pageId"]);
      expect(wiki?.metadata.error.length).toBeLessThanOrEqual(200);
    });

    it("writes nothing to the audit log while the instance is read-only", async () => {
      const { token } = await createToken({ accessLevel: "write" });
      await db.exec("INSERT INTO instance_settings (id, limits_json, state) VALUES ('instance', '{}', 'read_only')");
      forgetInstanceSettings(env);
      const refused = await call(token, "projectflare.tasks.create", { projectId: "prj_a", title: "No" });
      expect(refused.body.result.structuredContent.error.code).toBe("token_read_only");
      await call(token, "projectflare.tasks.create", { projectId: "prj_a" });
      expect(await db.all("SELECT id FROM audit_logs WHERE source = 'mcp'")).toEqual([]);
    });

    it("validates arguments and reports unknown tools", async () => {
      const { token } = await createToken({ accessLevel: "write" });
      const missing = await call(token, "projectflare.tasks.create", { projectId: "prj_a" });
      expect(missing.body.result.structuredContent.error.code).toBe("missing_argument:title");
      const extra = await call(token, "projectflare.tasks.get", { taskId: "tsk_a", sql: "DROP" });
      expect(extra.body.result.structuredContent.error.code).toBe("unknown_argument:sql");
      const unknown = await call(token, "projectflare.nope", {});
      expect(unknown.body.result.structuredContent.error.code).toBe("unknown_tool");
    });

    it("works with wiki pages", async () => {
      const { token } = await createToken({ accessLevel: "write" });
      const page = await call(token, "projectflare.wiki.create", {
        projectId: "prj_a",
        title: "Runbook",
        bodyMarkdown: "# Deploy\n\nSteps",
      });
      const pageId = page.body.result.structuredContent.id;
      const search = await call(token, "projectflare.wiki.list", { projectId: "prj_a", query: "steps" });
      expect(search.body.result.structuredContent.items).toEqual([
        expect.objectContaining({ id: pageId, excerpt: "# Deploy\n\nSteps" }),
      ]);
      await call(token, "projectflare.wiki.update", { pageId, bodyMarkdown: "# Deploy\n\nNew steps" });
      const got = await call(token, "projectflare.wiki.get", { pageId });
      expect(got.body.result.structuredContent.body_markdown).toBe("# Deploy\n\nNew steps");
    });

    it("refuses other origins, GET, batches and unsupported protocol versions", async () => {
      const { token } = await createToken({ accessLevel: "read" });
      expect(
        (await mcp(token, { jsonrpc: "2.0", id: 1, method: "ping" }, { origin: "https://evil.test" })).status,
      ).toBe(403);
      expect((await worker.fetch(new Request("http://pf.test/mcp"), env)).status).toBe(405);
      expect((await mcp(token, [{ jsonrpc: "2.0", id: 1, method: "ping" }])).status).toBe(400);
      const old = await mcp(token, { jsonrpc: "2.0", id: 1, method: "ping" }, { "mcp-protocol-version": "2020-01-01" });
      expect(old.body.error.data.supported).toContain("2025-06-18");
    });
  });
});
