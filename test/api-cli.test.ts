import { beforeEach, describe, expect, it } from "vitest";
import worker from "../packages/cloudflare/src";
import type { Env } from "../packages/cloudflare/src/infrastructure/cloudflare/env";
import { forgetInstanceSettings } from "../packages/cloudflare/src/infrastructure/database/repositories/instance-settings-repository";
import { apiRoutes } from "../packages/cloudflare/src/presentation/http/access-control";
import { cliRoutes, matchCliRoute } from "../packages/cloudflare/src/presentation/http/cli-routes";
import { createTestDatabase, type TestDatabase, testDialects } from "./support/databases";

describe("the /api/cli/ allow-list", () => {
  it("is exactly these routes, and no other route of the API answers under /api/cli/", () => {
    // Reachable without Cloudflare Access: a route added to or taken from the list shows here.
    const allowed = [
      "GET /api/me",
      "GET /api/projects",
      "GET /api/projects/:projectId",
      "GET /api/projects/:projectId/statuses",
      "GET /api/projects/:projectId/tasks",
      "POST /api/projects/:projectId/tasks",
      "GET /api/tasks/:taskId",
      "GET /api/workspaces/:workspaceId/tasks/:key",
      "PATCH /api/tasks/:taskId",
      "GET /api/tasks/:taskId/comments",
      "POST /api/tasks/:taskId/comments",
      "GET /api/projects/:projectId/wiki",
      "GET /api/projects/:projectId/wiki/search",
      "GET /api/wiki/:pageId",
    ];
    expect([...cliRoutes]).toEqual(allowed);
    const answered = apiRoutes.filter((route) => {
      const [method, pattern] = route.split(" ") as [string, string];
      const path = pattern.replace(/^\/api\//, "/api/cli/").replace(/:(\w+)/g, "some_$1");
      return matchCliRoute(method, path)?.route === route;
    });
    expect(answered.sort()).toEqual([...allowed].sort());
  });

  it("serves only the listed REST routes, under /api/cli/", () => {
    expect(matchCliRoute("GET", "/api/cli/tasks/tsk_a")?.route).toBe("GET /api/tasks/:taskId");
    expect(matchCliRoute("GET", "/api/tasks/tsk_a")).toBeNull();
    for (const [method, path] of [
      ["GET", "/api/cli/workspaces/ws_demo/members"],
      ["GET", "/api/cli/workspaces/ws_demo/api-tokens"],
      ["POST", "/api/cli/workspaces/ws_demo/invitations"],
      ["POST", "/api/cli/projects/prj_a/export"],
      ["DELETE", "/api/cli/projects/prj_a/milestones/m1"],
      ["GET", "/api/cli/system/instance"],
      ["PATCH", "/api/cli/me"],
      ["GET", "/api/cli/cli/me"],
    ] as const) {
      expect(matchCliRoute(method, path), `${method} ${path}`).toBeNull();
    }
    expect(cliRoutes.some((route) => route.startsWith("DELETE"))).toBe(false);
  });
});

describe.each(testDialects)("/api/cli/ on %s", (dialect) => {
  let env: Env;
  let db: TestDatabase;

  const owner = { "CF-Access-Authenticated-User-Email": "owner@example.com" };

  async function send(method: string, path: string, headers: Record<string, string>, body?: unknown) {
    const response = await worker.fetch(
      new Request(`http://pf.test${path}`, {
        method,
        headers: { ...headers, ...(body ? { "content-type": "application/json" } : {}) },
        body: body ? JSON.stringify(body) : undefined,
      }),
      env,
    );
    const text = await response.text();
    return { status: response.status, headers: response.headers, text, body: text ? (JSON.parse(text) as any) : null };
  }

  const api = (method: string, path: string, body?: unknown, headers: Record<string, string> = owner) =>
    send(method, path, headers, body);
  const cli = (token: string | null, method: string, path: string, body?: unknown, headers = {}) =>
    send(method, `/api/cli${path}`, { ...(token ? { authorization: `Bearer ${token}` } : {}), ...headers }, body);

  async function createToken(input: Record<string, unknown>, headers = owner) {
    const created = await api("POST", "/api/workspaces/ws_demo/api-tokens", { name: "cli", ...input }, headers);
    if (created.status !== 201) throw new Error(`token not created: ${created.text}`);
    return created.body as { token: string; apiToken: { id: string } };
  }

  beforeEach(async () => {
    db = await createTestDatabase(dialect);
    env = db.env;
    if ((await api("GET", "/api/me")).status !== 200) throw new Error("sign-in failed");
    await db.exec(`
    INSERT INTO projects (id, workspace_id, name, slug, key, last_task_number) VALUES ('prj_a', 'ws_demo', 'A', 'a', 'PA', 1), ('prj_b', 'ws_demo', 'B', 'b', 'PB', 1);
    INSERT INTO task_statuses (id, project_id, name, color, position, is_done, is_archived)
      SELECT s.id, p.id, s.name, '#64748b', s.position, s.is_done, 0
      FROM projects p, (SELECT 'todo' AS id, 'Todo' AS name, 1 AS position, 0 AS is_done
                        UNION ALL SELECT 'done', 'Done', 4, 1) s
      WHERE p.id IN ('prj_a', 'prj_b');
    INSERT INTO tasks (id, project_id, title, status, number) VALUES ('tsk_a', 'prj_a', 'Write the spec', 'todo', 1), ('tsk_b', 'prj_b', 'Secret B', 'todo', 1);
    INSERT INTO wiki_pages (id, project_id, title, slug, body_markdown) VALUES ('wp_a', 'prj_a', 'Guide', 'guide', 'Hello'), ('wp_b', 'prj_b', 'Hidden', 'hidden', 'No');
  `);
  });

  it("answers the token's user, organization and scope, never the token", async () => {
    const { token, apiToken } = await createToken({ accessLevel: "read", projectIds: ["prj_a"] });
    const me = await cli(token, "GET", "/me");
    expect(me.status).toBe(200);
    expect(me.body).toMatchObject({
      email: "owner@example.com",
      workspaces: [{ id: "ws_demo", name: expect.any(String), role: "owner" }],
      token: { id: apiToken.id, workspaceId: "ws_demo", accessLevel: "read", projectIds: ["prj_a"] },
    });
    expect(me.text).not.toContain(token);
    expect(me.text).not.toContain("hash");
    expect(me.headers.get("x-request-id")).toBeTruthy();
    // The browser's /api/me has no token part.
    expect((await api("GET", "/api/me")).body.token).toBeUndefined();
  });

  it("refuses requests without a valid token, with the same answer for every reason", async () => {
    const missing = await cli(null, "GET", "/projects");
    expect(missing.status).toBe(401);
    expect(missing.body).toEqual({ error: "token_required" });
    expect(missing.headers.get("www-authenticate")).toContain("Bearer");

    // Signed in through Cloudflare Access (headers, a cookie, a JWT) but no token: still 401.
    const accessOnly = await cli(null, "GET", "/projects", undefined, {
      ...owner,
      cookie: "CF_Authorization=anything",
      "cf-access-jwt-assertion": "anything",
    });
    expect(accessOnly.status).toBe(401);
    // Only the Authorization header counts.
    expect((await cli(null, "GET", "/projects", undefined, { "x-projectflare-token": "pft_x" })).status).toBe(401);

    const unknown = await cli("pft_nope", "GET", "/projects");
    expect(unknown.status).toBe(401);
    expect(unknown.body).toEqual({ error: "invalid_token" });

    const revoked = await createToken({ accessLevel: "read" });
    expect((await cli(revoked.token, "GET", "/projects")).status).toBe(200);
    expect((await api("DELETE", `/api/api-tokens/${revoked.apiToken.id}`)).status).toBe(200);
    expect(await cli(revoked.token, "GET", "/projects")).toMatchObject({
      status: 401,
      body: { error: "invalid_token" },
    });

    const expired = await createToken({ accessLevel: "read" });
    await db.exec(`UPDATE api_tokens SET expires_at = '2000-01-01T00:00:00.000Z' WHERE id = '${expired.apiToken.id}'`);
    expect(await cli(expired.token, "GET", "/projects")).toMatchObject({
      status: 401,
      body: { error: "invalid_token" },
    });

    const removed = await createToken({ accessLevel: "write" });
    await db.exec("DELETE FROM workspace_members");
    expect(await cli(removed.token, "GET", "/projects")).toMatchObject({
      status: 401,
      body: { error: "invalid_token" },
    });
  });

  it("answers 404 for a route off the allow-list, even with a valid token", async () => {
    const { token } = await createToken({ accessLevel: "write" });
    for (const [method, path] of [
      ["GET", "/workspaces/ws_demo/members"],
      ["GET", "/workspaces/ws_demo/api-tokens"],
      ["POST", "/workspaces/ws_demo/api-tokens"],
      ["GET", "/workspaces/ws_demo/audit-logs"],
      ["POST", "/projects/prj_a/export"],
      ["GET", "/projects/prj_a/webhook-endpoints"],
      ["GET", "/system/instance"],
      ["PATCH", "/me"],
      ["GET", "/nothing"],
      ["GET", ""],
    ] as const) {
      const answer = await cli(token, method, path, method === "GET" ? undefined : { name: "x" });
      expect(answer.status, `${method} ${path}`).toBe(404);
      expect(answer.body).toEqual({ error: "not_found" });
    }
    expect(await db.all("SELECT id FROM api_tokens")).toHaveLength(1);
  });

  it("gives the same JSON as the browser's routes, for a list and a task", async () => {
    const { token } = await createToken({ accessLevel: "read" });
    const browserList = await api("GET", "/api/projects/prj_a/tasks");
    const cliList = await cli(token, "GET", "/projects/prj_a/tasks");
    expect(cliList.status).toBe(200);
    expect(cliList.text).toBe(browserList.text);
    expect(cliList.headers.get("x-task-cursor")).toBe(browserList.headers.get("x-task-cursor"));
    expect(cliList.body[0]).toHaveProperty("projectId", "prj_a");

    // The delta cursor works as in the app: nothing changed since.
    const cursor = cliList.headers.get("x-task-cursor");
    expect(cursor).toBeTruthy();
    const changes = await cli(token, "GET", `/projects/prj_a/tasks?changedSince=${encodeURIComponent(cursor!)}`);
    expect(changes).toMatchObject({ status: 200, body: { reset: false, tasks: [] } });

    const browserTask = await api("GET", "/api/tasks/tsk_a");
    const cliTask = await cli(token, "GET", "/tasks/tsk_a");
    expect(cliTask.text).toBe(browserTask.text);
    const byKey = await cli(token, "GET", "/workspaces/ws_demo/tasks/PA-1");
    expect(byKey.text).toBe((await api("GET", "/api/workspaces/ws_demo/tasks/PA-1")).text);

    expect((await cli(token, "GET", "/projects/prj_a")).body).toMatchObject({ id: "prj_a" });
    expect((await cli(token, "GET", "/projects/prj_a/statuses")).status).toBe(200);
    expect((await cli(token, "GET", "/projects/prj_a/wiki")).body).toEqual([expect.objectContaining({ id: "wp_a" })]);
    expect((await cli(token, "GET", "/wiki/wp_a")).body).toMatchObject({ id: "wp_a", bodyMarkdown: "Hello" });
  });

  it("keeps a read-only token from writing, and audits the refusal", async () => {
    const { token, apiToken } = await createToken({ accessLevel: "read" });
    const created = await cli(token, "POST", "/projects/prj_a/tasks", { title: "No" });
    expect(created).toMatchObject({ status: 403, body: { error: "token_read_only" } });
    expect((await cli(token, "PATCH", "/tasks/tsk_a", { title: "No" })).status).toBe(403);
    expect((await cli(token, "POST", "/tasks/tsk_a/comments", { body: "No" })).status).toBe(403);
    expect(await db.get("SELECT COUNT(*) AS n FROM tasks WHERE title = 'No'")).toEqual({ n: 0 });
    expect(await db.get("SELECT title FROM tasks WHERE id = 'tsk_a'")).toEqual({ title: "Write the spec" });

    const audit = await db.all(
      "SELECT action, outcome, token_id, actor_type, metadata_json FROM audit_logs WHERE source = 'cli' ORDER BY action",
    );
    expect(audit.map((row) => [row.action, row.outcome, row.token_id, row.actor_type])).toEqual([
      ["comments.create", "failure", apiToken.id, "token"],
      ["tasks.create", "failure", apiToken.id, "token"],
      ["tasks.update", "failure", apiToken.id, "token"],
    ]);
    expect(JSON.parse(audit[1]!.metadata_json)).toEqual({ fields: ["title"], error: "token_read_only" });
  });

  it("keeps a token limited to one project out of the others, in lists and by id", async () => {
    const { token } = await createToken({ accessLevel: "write", projectIds: ["prj_a"] });
    expect((await cli(token, "GET", "/projects")).body.map((project: { id: string }) => project.id)).toEqual(["prj_a"]);
    expect((await cli(token, "GET", "/projects/prj_b")).status).toBe(404);
    expect((await cli(token, "GET", "/projects/prj_b/tasks")).status).toBe(404);
    expect((await cli(token, "GET", "/tasks/tsk_b")).status).toBe(404);
    expect((await cli(token, "GET", "/workspaces/ws_demo/tasks/PA-1")).body).toMatchObject({ id: "tsk_a" });
    expect((await cli(token, "GET", "/workspaces/ws_demo/tasks/PB-1")).body).toMatchObject({ error: "task_not_found" });
    expect((await cli(token, "GET", "/workspaces/ws_demo/tasks/by-key?keys=PB-1")).status).toBe(404);
    expect((await cli(token, "GET", "/wiki/wp_b")).status).toBe(404);
    expect((await cli(token, "PATCH", "/tasks/tsk_b", { title: "Owned" })).status).toBe(404);
    expect((await cli(token, "POST", "/projects/prj_b/tasks", { title: "Owned" })).status).toBe(404);
    expect(await db.get("SELECT title FROM tasks WHERE id = 'tsk_b'")).toEqual({ title: "Secret B" });
    expect(await db.get("SELECT COUNT(*) AS n FROM tasks WHERE title = 'Owned'")).toEqual({ n: 0 });
  });

  it("never gives more than the user's own role", async () => {
    await db.exec(`
      INSERT INTO users (id, email, name) VALUES ('usr_v', 'viewer@example.com', 'Viewer');
      INSERT INTO workspace_members (workspace_id, user_id, role) VALUES ('ws_demo', 'usr_v', 'member');
      INSERT INTO project_members (project_id, user_id, role) VALUES ('prj_a', 'usr_v', 'viewer');
    `);
    const { token } = await createToken(
      { accessLevel: "write" },
      { "CF-Access-Authenticated-User-Email": "viewer@example.com" },
    );
    expect((await cli(token, "GET", "/projects")).body.map((project: { id: string }) => project.id)).toEqual(["prj_a"]);
    const stored = async () => ({
      tasks: await db.all("SELECT id, title FROM tasks ORDER BY id"),
      comments: await db.get("SELECT COUNT(*) AS n FROM task_comments"),
    });
    const before = await stored();
    // A viewer reads their project through every route that reads, and no more with a write token than without.
    for (const path of [
      "/projects/prj_a",
      "/projects/prj_a/statuses",
      "/projects/prj_a/tasks",
      "/tasks/tsk_a",
      "/workspaces/ws_demo/tasks/PA-1",
      "/tasks/tsk_a/comments",
      "/projects/prj_a/wiki",
      "/projects/prj_a/wiki/search?q=guide",
      "/wiki/wp_a",
    ]) {
      expect((await cli(token, "GET", path)).status, path).toBe(200);
    }
    // Every route that writes is refused, as it is to the viewer in the app.
    const writes = [
      ["POST /api/projects/:projectId/tasks", "/projects/prj_a/tasks", { title: "x" }],
      ["PATCH /api/tasks/:taskId", "/tasks/tsk_a", { title: "x" }],
      ["POST /api/tasks/:taskId/comments", "/tasks/tsk_a/comments", { body: "x" }],
    ] as const;
    expect(writes.map(([route]) => route).sort()).toEqual(
      cliRoutes.filter((route) => !route.startsWith("GET ")).sort(),
    );
    const viewer = { "CF-Access-Authenticated-User-Email": "viewer@example.com" };
    const refused = { status: 403, body: { error: "forbidden" } };
    for (const [route, path, body] of writes) {
      const method = route.split(" ")[0] as string;
      expect(await cli(token, method, path, body), route).toMatchObject(refused);
      expect(await api(method, `/api${path}`, body, viewer), `${route} in the app`).toMatchObject(refused);
    }
    // A project the viewer is not in stays out of sight, whatever the token.
    expect((await cli(token, "GET", "/projects/prj_b/tasks")).status).toBe(404);
    expect((await cli(token, "PATCH", "/tasks/tsk_b", { title: "x" })).status).toBe(404);
    expect(await stored()).toEqual(before);
  });

  it("creates and changes tasks and comments as the token's user, and audits each write", async () => {
    const { token, apiToken } = await createToken({ accessLevel: "write" });
    const created = await cli(token, "POST", "/projects/prj_a/tasks", { title: "From the CLI", priority: "high" });
    expect(created.status).toBe(201);
    const taskId = created.body.id as string;

    const updated = await cli(token, "PATCH", `/tasks/${taskId}`, { status: "done" });
    expect(updated).toMatchObject({ status: 200, body: { id: taskId, status: "done" } });
    const comment = await cli(token, "POST", `/tasks/${taskId}/comments`, { body: "Done from the terminal." });
    expect(comment.status).toBe(201);
    const comments = await cli(token, "GET", `/tasks/${taskId}/comments`);
    expect(comments.body[0]).toMatchObject({ body: "Done from the terminal." });

    // Writes need a JSON body type, as the app's routes do.
    const plain = await worker.fetch(
      new Request("http://pf.test/api/cli/projects/prj_a/tasks", {
        method: "POST",
        headers: { authorization: `Bearer ${token}`, "content-type": "text/plain" },
        body: JSON.stringify({ title: "Plain" }),
      }),
      env,
    );
    expect(plain.status).toBe(415);

    const audit = await db.all(
      "SELECT action, outcome, token_id, target_id, project_id, operation_id FROM audit_logs WHERE source = 'cli' AND outcome = 'success' ORDER BY action",
    );
    expect(audit.map((row) => [row.action, row.token_id, row.target_id])).toEqual([
      ["comments.create", apiToken.id, taskId],
      ["tasks.create", apiToken.id, taskId],
      ["tasks.update", apiToken.id, taskId],
    ]);
    // The task's history names the token's change under the same operation as its audit entry.
    const update = audit.find((row) => row.action === "tasks.update")!;
    const events = await db.all(
      "SELECT actor_type, source, actor_user_id FROM task_events WHERE task_id = ? AND operation_id = ?",
      taskId,
      update.operation_id,
    );
    expect(events.length).toBeGreaterThan(0);
    expect(events[0]).toMatchObject({ actor_type: "token", source: "api" });
    // Reads are not recorded.
    expect(await db.all("SELECT id FROM audit_logs WHERE source = 'cli' AND action LIKE '%list%'")).toEqual([]);
  });

  it("refuses another site's change first, before the token is looked up, and records nothing", async () => {
    const { token } = await createToken({ accessLevel: "write" });
    const crossSite = { "sec-fetch-site": "cross-site" };
    for (const sent of [token, "pft_nope", null]) {
      expect(await cli(sent, "POST", "/projects/prj_a/tasks", { title: "No" }, crossSite)).toMatchObject({
        status: 403,
        body: { error: "cross_site_request" },
      });
    }
    expect(await db.get("SELECT COUNT(*) AS n FROM tasks WHERE title = 'No'")).toEqual({ n: 0 });
    expect(await db.all("SELECT id FROM audit_logs WHERE source = 'cli'")).toEqual([]);
  });

  it("only reads while the instance is read-only, and records nothing", async () => {
    const { token } = await createToken({ accessLevel: "write" });
    await db.exec("INSERT INTO instance_settings (id, limits_json, state) VALUES ('instance', '{}', 'read_only')");
    forgetInstanceSettings(env);
    expect((await cli(token, "GET", "/tasks/tsk_a")).status).toBe(200);
    expect(await cli(token, "PATCH", "/tasks/tsk_a", { title: "No" })).toMatchObject({
      status: 503,
      body: { error: "instance_read_only" },
    });
    expect(await db.get("SELECT title FROM tasks WHERE id = 'tsk_a'")).toEqual({ title: "Write the spec" });
    expect(await db.all("SELECT id FROM audit_logs WHERE source = 'cli'")).toEqual([]);
  });
});
