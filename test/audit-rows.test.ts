import { beforeEach, describe, expect, it } from "vitest";
import worker from "../packages/cloudflare/src";
import type { Env } from "../packages/cloudflare/src/infrastructure/cloudflare/env";
import { projectFlareMcpTools } from "../packages/core/src/mcp-api";
import { cliRoutes } from "../packages/cloudflare/src/presentation/http/cli-routes";
import { auditedWrites } from "../packages/cloudflare/src/presentation/http/route-audit";
import { writeToolRoutes } from "../packages/cloudflare/src/presentation/mcp/mcp-executor";
import { createTestDatabase, type TestDatabase, testDialects } from "./support/databases";

it("names every write of /api/cli/ and MCP once, in the one table", () => {
  for (const route of cliRoutes.filter((route) => !route.startsWith("GET "))) {
    expect(auditedWrites[route], route).toBeDefined();
  }
  const writeTools = projectFlareMcpTools.filter((tool) => tool.access === "write").map((tool) => tool.name);
  expect(Object.keys(writeToolRoutes).sort()).toEqual(writeTools.sort());
  for (const name of writeTools) expect(auditedWrites[writeToolRoutes[name]!], name).toBeDefined();
});

/**
 * The audit rows each way in writes, column by column: the app's REST routes (route-audit.ts), /api/cli/ and /mcp.
 * Pinned so that sharing their recorder cannot change what an organization reads in its log.
 */
describe.each(testDialects)("audit rows of REST, /api/cli/ and MCP writes on %s", (dialect) => {
  let env: Env;
  let db: TestDatabase;
  let ownerId: string;

  const owner = { "CF-Access-Authenticated-User-Email": "owner@example.com" };

  async function send(method: string, path: string, headers: Record<string, string>, body?: unknown) {
    const response = await worker.fetch(
      new Request(`http://pf.test${path}`, {
        method,
        headers: { ...headers, ...(body === undefined ? {} : { "content-type": "application/json" }) },
        body: body === undefined ? undefined : JSON.stringify(body),
      }),
      env,
    );
    const text = await response.text();
    return { status: response.status, body: text ? (JSON.parse(text) as any) : null };
  }

  const bearer = (token: string) => ({ authorization: `Bearer ${token}` });
  const mcp = (token: string, name: string, args: Record<string, unknown>) =>
    send(
      "POST",
      "/mcp",
      { ...bearer(token), accept: "application/json", "mcp-protocol-version": "2025-06-18" },
      { jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } },
    );

  async function createToken(accessLevel: "read" | "write") {
    const created = await send("POST", "/api/workspaces/ws_demo/api-tokens", owner, { name: "t", accessLevel });
    if (created.status !== 201) throw new Error(`token not created: ${JSON.stringify(created.body)}`);
    return created.body as { token: string; apiToken: { id: string } };
  }

  /** Every column but the row's id, its time and its operation id (random; checked to be there); not the first owner. */
  async function rows(source: string) {
    const found = await db.all(
      `SELECT workspace_id, project_id, actor_user_id, actor_type, token_id, source, operation_id, action,
              target_type, target_id, tool_name, outcome, metadata_json
       FROM audit_logs WHERE source = ? AND action <> 'workspace.first_owner' ORDER BY outcome DESC, action`,
      source,
    );
    return found.map(({ operation_id, metadata_json, ...row }) => {
      expect(operation_id).toEqual(expect.any(String));
      return { ...row, metadata: JSON.parse(metadata_json ?? "null") };
    });
  }

  beforeEach(async () => {
    db = await createTestDatabase(dialect);
    env = db.env;
    const me = await send("GET", "/api/me", owner);
    if (me.status !== 200) throw new Error("sign-in failed");
    ownerId = me.body.id;
    await db.exec(`
    INSERT INTO projects (id, workspace_id, name, slug) VALUES ('prj_a', 'ws_demo', 'A', 'a');
    INSERT INTO task_statuses (id, project_id, name, color, position, is_done, is_archived)
      VALUES ('todo', 'prj_a', 'Todo', '#64748b', 1, 0, 0);
    INSERT INTO tasks (id, project_id, title, status) VALUES ('tsk_a', 'prj_a', 'Write the spec', 'todo');
  `);
  });

  it("REST: a settings change and a refused one", async () => {
    expect((await send("PATCH", "/api/projects/prj_a", owner, { name: "A2" })).status).toBe(200);
    expect((await send("PATCH", "/api/workspaces/ws_demo/members/usr_nobody", owner, { role: "nope" })).status).toBe(
      400,
    );
    expect(await rows("ui")).toEqual([
      {
        workspace_id: "ws_demo",
        project_id: "prj_a",
        actor_user_id: ownerId,
        actor_type: "user",
        token_id: null,
        source: "ui",
        action: "project.update",
        target_type: "project",
        target_id: "prj_a",
        tool_name: null,
        outcome: "success",
        metadata: {},
      },
      {
        workspace_id: "ws_demo",
        project_id: null,
        actor_user_id: ownerId,
        actor_type: "user",
        token_id: null,
        source: "ui",
        action: "member.change_role",
        target_type: "user",
        target_id: "usr_nobody",
        tool_name: null,
        outcome: "failure",
        metadata: { role: "nope", error: "invalid_role" },
      },
    ]);
  });

  it("/api/cli/: a task created, and a write a read-only token may not make", async () => {
    const write = await createToken("write");
    const read = await createToken("read");
    const created = await send("POST", "/api/cli/projects/prj_a/tasks", bearer(write.token), { title: "CLI" });
    expect(created.status).toBe(201);
    expect((await send("PATCH", "/api/cli/tasks/tsk_a", bearer(read.token), { title: "No" })).status).toBe(403);
    const token = (tokenId: string) => ({
      workspace_id: "ws_demo",
      actor_user_id: ownerId,
      actor_type: "token",
      token_id: tokenId,
      source: "cli",
      target_type: "task",
      tool_name: null,
    });
    expect(await rows("cli")).toEqual([
      {
        ...token(write.apiToken.id),
        project_id: "prj_a",
        action: "tasks.create",
        target_id: created.body.id,
        outcome: "success",
        metadata: { fields: ["title"] },
      },
      {
        ...token(read.apiToken.id),
        project_id: null,
        action: "tasks.update",
        target_id: "tsk_a",
        outcome: "failure",
        metadata: { fields: ["title"], error: "token_read_only" },
      },
    ]);
  });

  it("MCP: a task created, and a write a read-only token may not make", async () => {
    const write = await createToken("write");
    const read = await createToken("read");
    const created = await mcp(write.token, "projectflare.tasks.create", { projectId: "prj_a", title: "MCP" });
    const taskId = created.body.result.structuredContent.id as string;
    expect(taskId).toEqual(expect.any(String));
    const refused = await mcp(read.token, "projectflare.tasks.set_status", { taskId: "tsk_a", status: "todo" });
    expect(refused.body.result.isError).toBe(true);
    const token = (tokenId: string) => ({
      workspace_id: "ws_demo",
      actor_user_id: ownerId,
      actor_type: "token",
      token_id: tokenId,
      source: "mcp",
      target_type: "task",
    });
    expect(await rows("mcp")).toEqual([
      {
        ...token(write.apiToken.id),
        project_id: "prj_a",
        action: "tasks.create",
        target_id: taskId,
        tool_name: "projectflare.tasks.create",
        outcome: "success",
        metadata: { arguments: ["projectId", "title"] },
      },
      {
        ...token(read.apiToken.id),
        project_id: null,
        action: "tasks.set_status",
        target_id: "tsk_a",
        tool_name: "projectflare.tasks.set_status",
        outcome: "failure",
        metadata: { arguments: ["taskId", "status"], error: "token_read_only" },
      },
    ]);
  });
});
