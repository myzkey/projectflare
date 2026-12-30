import { beforeEach, describe, expect, it } from "vitest";
import worker from "../packages/cloudflare/src";
import type { Env } from "../packages/cloudflare/src/infrastructure/cloudflare/env";
import { signIn } from "./support/api";
import { createTestDatabase, type TestDatabase, testDialects } from "./support/databases";

// One business flow, whatever the door (docs/architecture.md): the same task made or changed through REST, MCP, a
// generic webhook, and by an automation that reacts to it, leaves the same task, the same history and the same
// automation runs. Only who did it differs (source and actor).

type Row = Record<string, any>;

describe.each(testDialects)("the entry points agree on %s", (dialect) => {
  let env: Env;
  let db: TestDatabase;
  let token: string;
  const owner = { "CF-Access-Authenticated-User-Email": "owner@example.com" };

  async function send(method: string, path: string, body?: unknown, headers: Record<string, string> = owner) {
    const response = await worker.fetch(
      new Request(`http://pf.test${path}`, {
        method,
        headers: { ...headers, "content-type": "application/json" },
        body: body === undefined ? undefined : JSON.stringify(body),
      }),
      env,
    );
    return { status: response.status, body: (await response.json().catch(() => null)) as any };
  }

  async function mcp(name: string, args: Record<string, unknown>) {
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
    const { result } = (await response.json()) as any;
    if (result?.isError) throw new Error(JSON.stringify(result));
    return result.structuredContent ?? JSON.parse(result.content[0].text);
  }

  /** A task as the flows leave it, without what differs by nature (its id, number, times, who made it). */
  async function task(id: string) {
    return db.get(
      `SELECT title, description, status, priority, due_on, progress, version, completed_at
       FROM tasks WHERE id = '${id}'`,
    );
  }

  /** The task's history, in order of what it records: who did it is kept apart, as it differs by door. */
  async function history(id: string) {
    const rows = await db.all<Row>(
      `SELECT field, old_value_json, new_value_json, actor_type, source, automation_depth
       FROM task_events WHERE task_id = '${id}'`,
    );
    const changes = rows
      .map((row) => ({
        field: row.field,
        from: JSON.parse(row.old_value_json),
        to: JSON.parse(row.new_value_json),
        depth: Number(row.automation_depth),
      }))
      .sort(
        (a, b) =>
          a.depth - b.depth ||
          a.field.localeCompare(b.field) ||
          JSON.stringify(a.to).localeCompare(JSON.stringify(b.to)),
      );
    const by = [
      ...new Set(
        rows.filter((row) => Number(row.automation_depth) === 0).map((row) => `${row.actor_type}/${row.source}`),
      ),
    ];
    const automated = rows
      .filter((row) => Number(row.automation_depth) > 0)
      .every((row) => row.source === "automation");
    return { changes, by, automated };
  }

  async function runs(id: string) {
    const rows = await db.all<Row>(`SELECT rule_id, status FROM automation_runs WHERE task_id = '${id}'`);
    return rows.map((row) => `${row.rule_id === ruleIds.created ? "created" : "doing"}:${row.status}`).sort();
  }

  const ruleIds = { created: "", doing: "" };

  beforeEach(async () => {
    db = await createTestDatabase(dialect);
    env = db.env;
    await signIn(env);
    await db.exec(`
      INSERT INTO projects (id, workspace_id, name, slug, key, last_task_number) VALUES ('prj_a', 'ws_demo', 'A', 'a', 'A', 0);
      INSERT INTO task_statuses (id, project_id, name, color, position, is_done, is_archived) VALUES
        ('todo', 'prj_a', 'Todo', '#64748b', 1, 0, 0), ('doing', 'prj_a', 'Doing', '#2563eb', 2, 0, 0),
        ('done', 'prj_a', 'Done', '#16a34a', 3, 1, 0);
    `);
    token = (await send("POST", "/api/workspaces/ws_demo/api-tokens", { name: "agent", accessLevel: "write" })).body
      .token;
    // The fourth door: automations that react to what the others do.
    const created = await send("POST", "/api/projects/prj_a/automations", {
      name: "Urgent when made",
      trigger: { type: "task.created" },
      actions: [{ type: "set_priority", priority: "urgent" }],
    });
    const doing = await send("POST", "/api/projects/prj_a/automations", {
      name: "Low once started",
      trigger: { type: "task.status_changed", to: "doing" },
      actions: [{ type: "set_priority", priority: "low" }],
    });
    if (created.status !== 201 || doing.status !== 201) throw new Error("automations not created");
    ruleIds.created = created.body.id;
    ruleIds.doing = doing.body.id;
  });

  it("make the same task, history and automation runs from REST, MCP and a webhook", async () => {
    const input = { title: "Same", description: "Body", priority: "high", dueOn: "2027-01-31" };
    const rest = await send("POST", "/api/projects/prj_a/tasks", input);
    expect(rest.status).toBe(201);
    const viaMcp = await mcp("projectflare.tasks.create", { projectId: "prj_a", ...input });
    const endpoint = (await send("POST", "/api/projects/prj_a/webhook-endpoints", { name: "In" })).body;
    const hook = await send(
      "POST",
      `/api/webhooks/generic/${endpoint.id}`,
      { title: "Same", description: "Body", priority: "high", dueDate: "2027-01-31" },
      { authorization: `Bearer ${endpoint.token}` },
    );
    expect(hook.status).toBe(202);
    const ids = { rest: rest.body.id, mcp: viaMcp.id, webhook: hook.body.task.id };

    const expected = {
      title: "Same",
      description: "Body",
      status: "todo",
      priority: "urgent",
      due_on: "2027-01-31",
      progress: 0,
      version: 2,
      completed_at: null,
    };
    for (const [door, id] of Object.entries(ids)) {
      expect({ door, ...(await task(id)) }).toEqual({ door, ...expected });
      expect(await runs(id), door).toEqual(["created:succeeded"]);
    }
    const made = await Promise.all(Object.values(ids).map(history));
    for (const one of made) {
      expect(one.changes).toEqual([
        { field: "created", from: null, to: { title: "Same", status: "todo" }, depth: 0 },
        { field: "priority", from: "high", to: "urgent", depth: 1 },
      ]);
      expect(one.automated).toBe(true);
    }
    expect(made.map((one) => one.by)).toEqual([["user/ui"], ["token/mcp"], ["system/webhook"]]);
  });

  it("change a task the same way from REST and MCP, and the automation follows both alike", async () => {
    const ids: string[] = [];
    for (const title of ["By REST", "By MCP"]) {
      const made = await send("POST", "/api/projects/prj_a/tasks", { title, priority: "high" });
      ids.push(made.body.id);
    }
    const [restId, mcpId] = ids as [string, string];
    // The same two changes: the status, then the progress (MCP has a tool for each).
    expect((await send("PATCH", `/api/tasks/${restId}`, { status: "doing" })).status).toBe(200);
    expect((await send("PATCH", `/api/tasks/${restId}`, { progress: 30 })).status).toBe(200);
    await mcp("projectflare.tasks.set_status", { taskId: mcpId, status: "doing" });
    await mcp("projectflare.tasks.update", { taskId: mcpId, progress: 30 });

    for (const id of ids) {
      expect(await task(id)).toMatchObject({ status: "doing", priority: "low", progress: 30, version: 5 });
      expect(await runs(id)).toEqual(["created:succeeded", "doing:succeeded"]);
    }
    const [byRest, byMcp] = await Promise.all(ids.map(history));
    const withoutTitle = (changes: Row[]) => changes.filter((change) => change.field !== "created");
    expect(withoutTitle(byRest!.changes)).toEqual(withoutTitle(byMcp!.changes));
    expect(withoutTitle(byRest!.changes)).toEqual([
      { field: "progress", from: 0, to: 30, depth: 0 },
      { field: "status", from: "todo", to: "doing", depth: 0 },
      { field: "priority", from: "urgent", to: "low", depth: 1 },
      { field: "priority", from: "high", to: "urgent", depth: 1 },
    ]);
    expect(byMcp!.by).toEqual(["user/ui", "token/mcp"]);
  });
});
