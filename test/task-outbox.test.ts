import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import worker from "../packages/cloudflare/src";
import { createNotificationDelivery } from "../packages/cloudflare/src/infrastructure/cloudflare/notifications/delivery";
import type { Env } from "../packages/cloudflare/src/infrastructure/cloudflare/env";
import { processOutbox, redeliverOutbox } from "../packages/cloudflare/src/presentation/automation/task-flow";
import { createTestDatabase, type TestDatabase, testDialects } from "./support/databases";

describe.each(testDialects)("the outbox of task changes on %s", (dialect) => {
  let env: Env;
  let db: TestDatabase;
  let webhookStatus: number;
  let hooks: number;
  let sent: any[];
  let queueFails: boolean;
  const queue = {
    send: async (body: unknown) => {
      if (queueFails) throw new Error("queue unavailable");
      sent.push(body);
    },
  };

  async function api(method: string, path: string, body?: unknown, on: Env = env) {
    const response = await worker.fetch(
      new Request(`http://pf.test${path}`, {
        method,
        headers: { "CF-Access-Authenticated-User-Email": "owner@example.com", "content-type": "application/json" },
        body: body === undefined ? undefined : JSON.stringify(body),
      }),
      on,
    );
    return { status: response.status, body: (await response.json().catch(() => null)) as any };
  }
  const outbox = () => db.all("SELECT * FROM outbox_messages ORDER BY created_at, id") as Promise<any[]>;
  const count = async (sql: string) => ((await db.all(sql)) as any[]).length;
  const priorityChanges = () =>
    count("SELECT id FROM task_events WHERE field = 'priority' AND source = 'automation' AND project_id = 'prj_o'");
  /** Delivers the queued messages, as the queue would. */
  async function consume(messages = sent.splice(0)) {
    const batch = messages.map((body, index) => ({
      id: `m${index}`,
      body,
      attempts: 1,
      timestamp: new Date(),
      ack: vi.fn(),
      retry: vi.fn(),
    }));
    await worker.queue!(
      { queue: "projectflare-events", messages: batch, ackAll: vi.fn(), retryAll: vi.fn() } as never,
      env,
    );
    return batch;
  }
  const later = () => new Date(Date.now() + 2 * 24 * 60 * 60 * 1000);

  beforeEach(async () => {
    db = await createTestDatabase(dialect);
    env = db.env;
    sent = [];
    queueFails = false;
    webhookStatus = 200;
    hooks = 0;
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        hooks += 1;
        return new Response(null, { status: webhookStatus });
      }),
    );
    if ((await api("GET", "/api/me")).status !== 200) throw new Error("sign-in failed");
    await db.exec(`
    INSERT INTO projects (id, workspace_id, name, slug, key) VALUES ('prj_o', 'ws_demo', 'Outbox', 'outbox', 'OB');
    INSERT INTO task_statuses (id, project_id, name, color, position, is_done, is_archived) VALUES
      ('todo', 'prj_o', 'Todo', '#64748b', 1, 0, 0),
      ('doing', 'prj_o', 'Doing', '#64748b', 2, 0, 0);
    INSERT INTO tasks (id, project_id, title, status, version) VALUES ('tsk_o', 'prj_o', 'Ship', 'todo', 1);
    INSERT INTO users (id, email, name) VALUES ('usr_o_dev', 'dev-o@example.com', 'Dev');
    INSERT INTO workspace_members (workspace_id, user_id, role) VALUES ('ws_demo', 'usr_o_dev', 'member');
    INSERT INTO project_members (project_id, user_id, role) VALUES ('prj_o', 'usr_o_dev', 'editor');
  `);
    const rule = await api("POST", "/api/projects/prj_o/automations", {
      name: "Escalate",
      trigger: { type: "task.status_changed", to: "doing" },
      actions: [{ type: "set_priority", priority: "urgent" }],
    });
    if (rule.status !== 201) throw new Error(JSON.stringify(rule.body));
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("answers a saved change as saved when the queue fails, and the cron sends its work later", async () => {
    env = { ...env, PROJECTFLARE_QUEUE: queue as never };
    queueFails = true;
    const created = await api("POST", "/api/projects/prj_o/tasks", { title: "Once" });
    expect(created.status).toBe(201);
    const changed = await api("PATCH", "/api/tasks/tsk_o", { status: "doing" });
    expect(changed.status).toBe(200);
    expect(await count("SELECT id FROM tasks WHERE title = 'Once'")).toBe(1);
    const rows = await outbox();
    expect(rows).toHaveLength(2);
    expect(rows.every((row) => !row.dispatched_at && Number(row.attempts) === 1 && row.last_error)).toBe(true);
    expect(await priorityChanges()).toBe(0);

    // The queue is back: the cron sends both, once they are due, and their work is done.
    queueFails = false;
    await redeliverOutbox(env, new Date());
    expect(sent).toHaveLength(0);
    await redeliverOutbox(env, later());
    expect(sent).toEqual(rows.map((row) => ({ type: "outbox.dispatch", id: row.id })));
    const delivered = await consume();
    expect(delivered.every((message) => message.ack.mock.calls.length === 1)).toBe(true);
    expect(await priorityChanges()).toBe(1);
    expect(await count("SELECT id FROM notifications WHERE project_id = 'prj_o' AND title = 'Task created'")).toBe(1);
  });

  it("does the work once when a message comes twice (sent, but its sending not recorded)", async () => {
    env = { ...env, PROJECTFLARE_QUEUE: queue as never };
    await api("POST", "/api/projects/prj_o/tasks", { title: "Twice", assigneeUserId: "usr_o_dev" });
    await api("PATCH", "/api/tasks/tsk_o", { status: "doing", assigneeUserId: "usr_o_dev" });
    expect(sent).toHaveLength(2);
    // As if the worker had stopped before writing dispatched_at: the cron sends them again.
    await db.exec("UPDATE outbox_messages SET dispatched_at = NULL");
    await redeliverOutbox(env, new Date());
    expect(sent).toHaveLength(4);
    await consume();
    for (const row of await outbox()) await processOutbox(env, row.id);

    expect(await priorityChanges()).toBe(1);
    expect(await count("SELECT id FROM notifications WHERE project_id = 'prj_o' AND title = 'Task created'")).toBe(1);
    // One for the new task, one for tsk_o: each once.
    expect(await count("SELECT id FROM inbox_notifications WHERE user_id = 'usr_o_dev' AND kind = 'assigned'")).toBe(2);
    expect((await outbox()).filter((row) => row.type === "task.changed").every((row) => row.processed_at)).toBe(true);
  });

  it("writes no outbox row for a change that was not saved", async () => {
    const before = (await outbox()).length;
    const stale = await api("PATCH", "/api/tasks/tsk_o", { status: "doing", expectedVersion: 99 });
    expect(stale.status).toBe(409);
    const unknown = await api("POST", "/api/projects/prj_o/tasks", { title: "x", status: "no_such_status" });
    expect(unknown.status).toBe(400);
    expect(await outbox()).toHaveLength(before);
  });

  it("without a queue, a failing automation does not fail the change, and the cron tries it again", async () => {
    await api("POST", "/api/projects/prj_o/automations", {
      name: "Tell",
      trigger: { type: "task.status_changed", to: "doing" },
      actions: [{ type: "webhook", url: "https://hooks.example.com/a" }],
    });
    webhookStatus = 500;
    const changed = await api("PATCH", "/api/tasks/tsk_o", { status: "doing" });
    expect(changed).toMatchObject({ status: 200, body: { status: "doing" } });
    const [row] = (await outbox()).filter((candidate) => !candidate.processed_at);
    expect(row).toMatchObject({ attempts: expect.anything(), processed_at: null });
    expect(row.last_error).toContain("webhook answered 500");

    webhookStatus = 200;
    await redeliverOutbox(env, later());
    expect((await outbox()).every((candidate) => candidate.processed_at)).toBe(true);
    expect(await priorityChanges()).toBe(1);
  });

  it("marks a row of another type done, and gives back one whose payload cannot be read", async () => {
    const now = new Date().toISOString();
    await db.exec(`
    INSERT INTO outbox_messages (id, type, payload_json, created_at, available_at) VALUES
      ('obx_other', 'other.kind', '{}', '${now}', '${now}'),
      ('obx_bad', 'task.changed', 'not json', '${now}', '${now}');
  `);
    await processOutbox(env, "obx_other");
    await expect(processOutbox(env, "obx_bad")).rejects.toThrow("obx_bad payload unreadable");
    const rows = Object.fromEntries((await outbox()).map((row) => [row.id, row]));
    expect(rows.obx_other.processed_at).toBeTruthy();
    expect(rows.obx_bad).toMatchObject({ processed_at: null, lease_until: null });
    expect(rows.obx_bad.last_error).toContain("unreadable");
  });

  it("deletes the rows done more than a week ago", async () => {
    await api("PATCH", "/api/tasks/tsk_o", { status: "doing" });
    const rows = await outbox();
    expect(rows.length).toBeGreaterThan(0);
    await redeliverOutbox(env, new Date(Date.now() + 6 * 24 * 60 * 60 * 1000));
    expect(await outbox()).toHaveLength(rows.length);
    await redeliverOutbox(env, new Date(Date.now() + 8 * 24 * 60 * 60 * 1000));
    expect(await outbox()).toHaveLength(0);
  });

  it("answers a GitHub delivery the queue refused as received, and the cron sends it", async () => {
    env = { ...env, PROJECTFLARE_QUEUE: queue as never };
    await db.exec(`
    INSERT INTO github_integrations (id, workspace_id) VALUES ('ghi_o', 'ws_demo');
    INSERT INTO github_repositories (id, github_integration_id, project_id, owner, name, repository_url)
      VALUES ('ghr_o', 'ghi_o', 'prj_o', 'acme', 'app', 'https://github.com/acme/app');
  `);
    queueFails = true;
    const response = await worker.fetch(
      new Request("http://pf.test/api/github/webhook", {
        method: "POST",
        headers: { "content-type": "application/json", "x-github-event": "issues", "x-github-delivery": "d-1" },
        body: JSON.stringify({
          action: "opened",
          repository: { full_name: "acme/app" },
          issue: { number: 1, title: "Bug", html_url: "https://github.com/acme/app/issues/1", state: "open" },
        }),
      }),
      { ...env, AUTH_MODE: "development" } as Env,
    );
    expect(response.status).toBe(202);
    expect(await db.get("SELECT status, error FROM webhook_events WHERE external_id = 'd-1'")).toEqual({
      status: "failed",
      error: "queue_send_failed",
    });

    queueFails = false;
    const pending: Promise<unknown>[] = [];
    await worker.scheduled!({ cron: "0 * * * *", scheduledTime: Date.now() } as never, env, {
      waitUntil: (promise: Promise<unknown>) => void pending.push(promise),
    } as never);
    await Promise.all(pending);
    const github = sent.filter((message) => message.type === "github.webhook");
    expect(github).toHaveLength(1);
    await consume(github);
    expect(await count("SELECT id FROM tasks WHERE github_issue_url = 'https://github.com/acme/app/issues/1'")).toBe(1);
  });
});

describe("notification delivery", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("gives up on a slow channel and logs an error answer", async () => {
    const fetchMock = vi.fn(async (_url: string, _init: RequestInit) => new Response(null, { status: 502 }));
    vi.stubGlobal("fetch", fetchMock);
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    await createNotificationDelivery().send(
      { id: "ch_1", channelType: "webhook", targetUrl: "https://hooks.example.com/n" } as never,
      { title: "Hi", body: "There", source: "app" } as never,
    );
    expect(fetchMock.mock.calls[0]?.[1]?.signal).toBeInstanceOf(AbortSignal);
    expect(warn).toHaveBeenCalledWith("notification channel ch_1 failed: webhook answered 502");
  });
});
