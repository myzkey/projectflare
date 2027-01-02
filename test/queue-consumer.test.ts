import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Env } from "../packages/cloudflare/src/infrastructure/cloudflare/env";
import { deliverQueue, queueMessage, type TestQueueMessage } from "./support/queue";
import { createTestDatabase, type TestDatabase, testDialects } from "./support/databases";
import { createApi, signIn } from "./support/api";
import { seedProjects } from "./support/seed";

describe.each(testDialects)("queue consumer on %s", (dialect) => {
  let env: Env;
  let db: TestDatabase;

  const api = createApi(() => env);

  const message = queueMessage;
  const consume = (queue: string, messages: TestQueueMessage[]) => deliverQueue(env, messages, queue);
  const projectNotifications = async () =>
    ((await db.all("SELECT title FROM notifications WHERE project_id = 'prj_a'")) as any[]).length;

  beforeEach(async () => {
    db = await createTestDatabase(dialect);
    env = db.env;
    await signIn(env);
    await seedProjects(db, { id: "prj_a", name: "A", slug: "a" });
    await db.exec(`
      INSERT INTO task_statuses (id, project_id, name, color, position, is_done, is_archived) VALUES
      ('todo', 'prj_a', 'Todo', '#64748b', 1, 0, 0), ('doing', 'prj_a', 'Doing', '#64748b', 2, 0, 0);
      INSERT INTO tasks (id, project_id, title, status) VALUES ('tsk_a', 'prj_a', 'Write the spec', 'todo');
    `);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("retries only the message that failed, records its error, and handles the rest of the batch", async () => {
    const made = await api("POST", "/api/projects/prj_a/automations", {
      name: "Late",
      trigger: { type: "task.overdue" },
      actions: [{ type: "notify", title: "Late", body: "{{task.title}}" }],
    });
    expect(made.status).toBe(201);
    const evaluate = { type: "automation.evaluate", projectId: "prj_a", taskId: "tsk_a" };
    // Without its trigger the message cannot be handled.
    const broken = message("m_broken", { ...evaluate, taskId: "x" }, 2);
    const unknown = message("m_unknown", { type: "something.new", projectId: "prj_a" });
    const fine = message("m_fine", { ...evaluate, trigger: { kind: "overdue", dueOn: "2026-01-01" } });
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
        message_type: "automation.evaluate",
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

  it("rejects a message without the fields its type needs, naming them", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const broken = [
      message("m_github", { type: "github.webhook", eventId: "evt_1" }),
      message("m_github_empty", { type: "github.webhook", eventId: "", eventName: 5 }),
      message("m_outbox", { type: "outbox.dispatch" }),
      message("m_recurrence", { type: "recurrence.run", recurrenceId: "rec_1" }),
      message("m_recurrence_empty", { type: "recurrence.run" }),
    ];
    await consume("projectflare-events", broken);
    for (const failed of broken) {
      expect(failed.ack, failed.id).not.toHaveBeenCalled();
      expect(failed.retry, failed.id).toHaveBeenCalledExactlyOnceWith({ delaySeconds: 30 });
    }
    const failures = await db.all("SELECT message_id, error FROM queue_failures ORDER BY message_id");
    expect(failures).toEqual([
      { message_id: "m_github", error: "invalid github.webhook message: missing eventName" },
      { message_id: "m_github_empty", error: "invalid github.webhook message: missing eventId, eventName" },
      { message_id: "m_outbox", error: "invalid outbox.dispatch message: missing id" },
      { message_id: "m_recurrence", error: "invalid recurrence.run message: missing occurrenceDate" },
      {
        message_id: "m_recurrence_empty",
        error: "invalid recurrence.run message: missing recurrenceId, occurrenceDate",
      },
    ]);
  });

  it("waits twice as long after each try, up to five minutes", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const delays: Record<number, number> = {};
    for (const attempts of [1, 2, 3, 4, 5, 6, 20]) {
      const failing = message(`m_${attempts}`, { type: "outbox.dispatch" }, attempts);
      await consume("projectflare-events", [failing]);
      delays[attempts] = failing.retry.mock.calls[0]?.[0].delaySeconds;
    }
    expect(delays).toEqual({ 1: 30, 2: 60, 3: 120, 4: 240, 5: 300, 6: 300, 20: 300 });
  });

  it("goes on with the batch when a failure cannot be recorded", async () => {
    const logged = vi.spyOn(console, "error").mockImplementation(() => undefined);
    await db.exec("DROP TABLE queue_failures");
    const broken = message("m_broken", { type: "outbox.dispatch" });
    const alsoBroken = message("m_also", { type: "recurrence.run" });
    const fine = message("m_fine", {
      type: "automation.evaluate",
      projectId: "prj_a",
      taskId: "tsk_a",
      trigger: { kind: "overdue", dueOn: "2026-01-01" },
    });
    await consume("projectflare-events", [broken, alsoBroken, fine]);
    // Each failure is still retried, and the message after them is handled.
    expect(broken.retry).toHaveBeenCalledExactlyOnceWith({ delaySeconds: 30 });
    expect(alsoBroken.retry).toHaveBeenCalledExactlyOnceWith({ delaySeconds: 30 });
    expect(fine.ack).toHaveBeenCalledOnce();
    expect(fine.retry).not.toHaveBeenCalled();
    // What could not be recorded is logged: the message's failure and the recording's own.
    expect(logged.mock.calls.length).toBeGreaterThanOrEqual(4);
  });

  it("retries a dead letter it cannot record, and records the others of the batch", async () => {
    const logged = vi.spyOn(console, "error").mockImplementation(() => undefined);
    // A body that cannot be written as JSON, so recording this one fails.
    const unwritable = message("m_unwritable", { type: "github.webhook", eventId: "evt_1", size: 1n });
    const fine = message("m_fine", { type: "github.webhook", eventId: "evt_2" });
    await consume("projectflare-events-dlq", [unwritable, fine]);
    expect(unwritable.ack).not.toHaveBeenCalled();
    expect(unwritable.retry).toHaveBeenCalledExactlyOnceWith();
    expect(fine.ack).toHaveBeenCalledOnce();
    expect(fine.retry).not.toHaveBeenCalled();
    expect(await db.all("SELECT message_id FROM queue_failures")).toEqual([{ message_id: "m_fine" }]);
    // The log names the dead letter by id and type, never by its body.
    expect(logged.mock.calls.flat().map(String)).toContain("dead letter m_fine: github.webhook");

    // With the table gone nothing can be recorded: every dead letter stays in the queue.
    await db.exec("DROP TABLE queue_failures");
    const kept = [message("m_1", { type: "outbox.dispatch", id: "o1" }), message("m_2", { type: "something.new" })];
    await consume("projectflare-events-dlq", kept);
    for (const dead of kept) {
      expect(dead.ack, dead.id).not.toHaveBeenCalled();
      expect(dead.retry, dead.id).toHaveBeenCalledOnce();
    }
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
