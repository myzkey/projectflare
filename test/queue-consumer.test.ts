import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import worker from "../packages/cloudflare/src";
import type { Env } from "../packages/cloudflare/src/infrastructure/cloudflare/env";
import { createTestDatabase, type TestDatabase, testDialects } from "./support/databases";

describe.each(testDialects)("queue consumer on %s", (dialect) => {
  let env: Env;
  let db: TestDatabase;

  async function api(method: string, path: string, body?: unknown) {
    const response = await worker.fetch(
      new Request(`http://pf.test${path}`, {
        method,
        headers: {
          "CF-Access-Authenticated-User-Email": "owner@example.com",
          ...(body ? { "content-type": "application/json" } : {}),
        },
        body: body ? JSON.stringify(body) : undefined,
      }),
      env,
    );
    return { status: response.status, body: (await response.json().catch(() => null)) as any };
  }

  function message(id: string, body: unknown, attempts = 1) {
    return { id, body, attempts, timestamp: new Date(), ack: vi.fn(), retry: vi.fn() };
  }
  async function consume(queue: string, messages: ReturnType<typeof message>[]) {
    await worker.queue!({ queue, messages, ackAll: vi.fn(), retryAll: vi.fn() } as never, env);
  }
  const projectNotifications = async () =>
    ((await db.all("SELECT title FROM notifications WHERE project_id = 'prj_a'")) as any[]).length;

  beforeEach(async () => {
    db = await createTestDatabase(dialect);
    env = db.env;
    if ((await api("GET", "/api/me")).status !== 200) throw new Error("sign-in failed");
    await db.exec(`
    INSERT INTO projects (id, workspace_id, name, slug) VALUES ('prj_a', 'ws_demo', 'A', 'a');
    INSERT INTO task_statuses (id, project_id, name, color, position, is_done, is_archived) VALUES
      ('todo', 'prj_a', 'Todo', '#64748b', 1, 0, 0), ('doing', 'prj_a', 'Doing', '#64748b', 2, 0, 0);
    INSERT INTO tasks (id, project_id, title, status) VALUES ('tsk_a', 'prj_a', 'Write the spec', 'todo');
  `);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("retries only the message that failed, records its error, and handles the rest of the batch", async () => {
    const broken = message("m_broken", { type: "generic.task.created", projectId: "prj_missing", taskId: "x" }, 2);
    const unknown = message("m_unknown", { type: "something.new", projectId: "prj_a" });
    const fine = message("m_fine", { type: "generic.task.created", projectId: "prj_a", taskId: "tsk_a", source: null });
    await consume("projectflare-events", [broken, unknown, fine]);

    expect(fine.ack).toHaveBeenCalledOnce();
    expect(fine.retry).not.toHaveBeenCalled();
    expect(await projectNotifications()).toBe(1);
    for (const failed of [broken, unknown]) {
      expect(failed.ack).not.toHaveBeenCalled();
      expect(failed.retry).toHaveBeenCalledOnce();
    }
    expect(broken.retry).toHaveBeenCalledWith({ delaySeconds: 60 });
    // Another version's message waits longer, for that version to take it.
    expect(unknown.retry).toHaveBeenCalledWith({ delaySeconds: 900 });
    const failures = (await db.all(
      "SELECT message_id, queue, message_type, target_id, error, attempts, dead_at FROM queue_failures ORDER BY message_id",
    )) as any[];
    expect(failures).toEqual([
      expect.objectContaining({
        message_id: "m_broken",
        queue: "projectflare-events",
        message_type: "generic.task.created",
        target_id: "x",
        attempts: 2,
        dead_at: null,
      }),
      expect.objectContaining({
        message_id: "m_unknown",
        message_type: "something.new",
        target_id: "prj_a",
        error: "unknown queue message type: something.new",
      }),
    ]);
    expect(failures[0].error).toBeTruthy();
  });

  it("records a dead letter with what the message was, next to its last error", async () => {
    const body = { type: "something.new", projectId: "prj_a" };
    await consume("projectflare-events", [message("m_dead", body, 6)]);
    const dead = message("m_dead", body);
    const another = message("m_other", { type: "github.webhook", eventId: "evt_1" });
    await consume("projectflare-events-dlq", [dead, another]);
    expect(dead.ack).toHaveBeenCalledOnce();
    expect(another.ack).toHaveBeenCalledOnce();
    const rows = (await db.all(
      "SELECT message_id, message_type, target_id, error, body_json, dead_at FROM queue_failures ORDER BY message_id",
    )) as any[];
    expect(rows).toEqual([
      expect.objectContaining({ message_id: "m_dead", error: "unknown queue message type: something.new" }),
      expect.objectContaining({
        message_id: "m_other",
        message_type: "github.webhook",
        target_id: "evt_1",
        error: null,
      }),
    ]);
    expect(rows.every((row) => row.dead_at)).toBe(true);
    expect(JSON.parse(rows[1].body_json)).toEqual({ type: "github.webhook", eventId: "evt_1" });
  });

  it("retries a failed automation run from the runs list, without running its finished actions again", async () => {
    let webhookFails = true;
    const hooks: string[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (_url: string, init: RequestInit) => {
        hooks.push(new Headers(init.headers).get("idempotency-key") ?? "");
        return new Response(null, { status: webhookFails ? 503 : 200 });
      }),
    );
    const created = await api("POST", "/api/projects/prj_a/automations", {
      name: "Tell",
      trigger: { type: "task.status_changed", to: "doing" },
      actions: [
        { type: "notify", title: "Started", body: "{{task.title}}" },
        { type: "webhook", url: "https://hooks.example.com/a" },
      ],
    });
    expect(created.status).toBe(201);
    await api("PATCH", "/api/tasks/tsk_a", { status: "doing" });
    const [run] = (await api("GET", "/api/projects/prj_a/automation-runs")).body;
    expect(run).toMatchObject({ status: "failed" });

    webhookFails = false;
    const retried = await api("POST", `/api/projects/prj_a/automation-runs/${run.id}/retry`, {});
    expect(retried).toMatchObject({ status: 200, body: { queued: false, status: "succeeded" } });
    expect(hooks).toEqual([`${run.id}:1`, `${run.id}:1`]);
    expect(
      ((await db.all("SELECT * FROM notifications WHERE project_id = 'prj_a' AND source = 'automation'")) as any[])
        .length,
    ).toBe(1);

    // Only a failed run, of this project, can be retried.
    expect((await api("POST", `/api/projects/prj_a/automation-runs/${run.id}/retry`, {})).body).toMatchObject({
      error: "automation_run_not_failed",
    });
    expect((await api("POST", "/api/projects/prj_a/automation-runs/nope/retry", {})).status).toBe(404);
  });
});
