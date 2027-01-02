import { beforeEach, describe, expect, it } from "vitest";
import worker from "../packages/cloudflare/src";
import type { Env } from "../packages/cloudflare/src/infrastructure/cloudflare/env";
import { claimWebhookEvent, requeueWebhookEvent } from "../packages/core/src/domain/webhook";
import { createWebhookEventRepository } from "../packages/cloudflare/src/infrastructure/database/repositories/webhook-event-repository";
import { createTestQueue, deliverQueue, queueMessage } from "./support/queue";
import { createTestDatabase, type TestDatabase, testDialects } from "./support/databases";
import { callApi, signIn } from "./support/api";
import { seedProjects } from "./support/seed";

describe.each(testDialects)("webhook de-duplication and order on %s", (dialect) => {
  let env: Env;
  let db: TestDatabase;
  const issueUrl = "https://github.com/acme/app/issues/7";
  const issue = (fields: Record<string, unknown> = {}) => ({
    number: 7,
    title: "Crash",
    html_url: issueUrl,
    state: "open",
    updated_at: "2026-12-01T10:00:00Z",
    ...fields,
  });

  async function deliver(event: string, payload: Record<string, unknown>, deliveryId: string | null) {
    const response = await worker.fetch(
      new Request("http://pf.test/api/github/webhook", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-github-event": event,
          ...(deliveryId ? { "x-github-delivery": deliveryId } : {}),
        },
        body: JSON.stringify({ repository: { full_name: "acme/app" }, ...payload }),
      }),
      env,
    );
    return { status: response.status, body: (await response.json().catch(() => null)) as any };
  }
  const api = (method: string, path: string, body?: unknown, headers: Record<string, string> = {}) =>
    callApi(env, path, { method, body, headers });
  const tasks = async () => (await db.all("SELECT * FROM tasks WHERE github_issue_url = ?", issueUrl)) as any[];
  const comments = async () => (await db.all("SELECT body FROM task_comments ORDER BY created_at, body")) as any[];
  const notifications = async (title: string) =>
    ((await db.all("SELECT id FROM notifications WHERE project_id = 'prj_gh' AND title = ?", title)) as any[]).length;

  beforeEach(async () => {
    db = await createTestDatabase(dialect);
    env = { ...db.env, AUTH_MODE: "development" } as Env;
    await signIn(env);
    await seedProjects(db, { id: "prj_gh", name: "GitHub", slug: "github", key: "GH" });
    await db.exec(`
      INSERT INTO task_statuses (id, project_id, name, color, position, is_done, is_archived) VALUES
      ('st_backlog', 'prj_gh', 'Backlog', '#64748b', 1, 0, 0),
      ('st_shipped', 'prj_gh', 'Shipped', '#64748b', 2, 1, 0);
      INSERT INTO github_integrations (id, workspace_id) VALUES ('ghi_1', 'ws_demo');
      INSERT INTO github_repositories (id, github_integration_id, project_id, owner, name, repository_url)
      VALUES ('ghr_1', 'ghi_1', 'prj_gh', 'acme', 'app', 'https://github.com/acme/app');
    `);
  });

  it("makes one task, comment and notification however often a delivery comes, also after a failed attempt", async () => {
    expect(await deliver("issues", { action: "opened", issue: issue() }, "d-open")).toMatchObject({
      status: 202,
      body: { duplicate: false },
    });
    expect((await deliver("issues", { action: "opened", issue: issue() }, "d-open")).body).toMatchObject({
      duplicate: true,
    });
    const comment = {
      action: "created",
      issue: issue(),
      comment: { id: 501, body: "Same here", user: { login: "mia" } },
    };
    await deliver("issue_comment", comment, "d-comment");
    await deliver("issue_comment", comment, "d-comment");
    // As if the first attempt had failed after writing: sent again, it writes nothing twice.
    await db.exec("UPDATE webhook_events SET status = 'failed' WHERE external_id = 'd-comment'");
    await deliver("issue_comment", comment, "d-comment");
    // A delivery under another id (GitHub's own retry of a timeout) is still one comment.
    await deliver("issue_comment", comment, "d-comment-2");

    expect(await tasks()).toHaveLength(1);
    expect(await comments()).toEqual([{ body: "[GitHub:mia] Same here" }]);
    expect(await notifications("GitHub comment synced")).toBe(1);
    expect(await notifications("Task created")).toBe(1);
    const events = (await db.all("SELECT status FROM webhook_events WHERE external_id = 'd-comment'")) as any[];
    expect(events).toEqual([{ status: "processed" }]);
  });

  it("edits and deletes the comment edited and deleted on GitHub", async () => {
    await deliver("issues", { action: "opened", issue: issue() }, "d-open");
    const base = { issue: issue(), comment: { id: 77, user: { login: "mia" } } };
    await deliver("issue_comment", { ...base, action: "created", comment: { ...base.comment, body: "First" } }, "d-1");
    await deliver("issue_comment", { ...base, action: "edited", comment: { ...base.comment, body: "Second" } }, "d-2");
    expect(await comments()).toEqual([{ body: "[GitHub:mia] Second" }]);
    await deliver("issue_comment", { ...base, action: "deleted", comment: { ...base.comment, body: "Second" } }, "d-3");
    expect(await comments()).toEqual([]);
  });

  it("makes one task for an issue whose events arrive at the same time", async () => {
    const results = await Promise.all([
      deliver("issues", { action: "opened", issue: issue() }, "d-opened"),
      deliver("issues", { action: "labeled", issue: issue() }, "d-labeled"),
    ]);
    expect(await tasks()).toHaveLength(1);
    // The one that found the task being made failed, to be retried: then it finds the task.
    const failed = (await api("GET", "/api/projects/prj_gh/webhook-events?status=failed")).body as any[];
    expect(failed.length).toBe(results.filter((result) => result.status !== 202).length);
    for (const event of failed) {
      expect(event.error).toBe("github_issue_sync_in_progress");
      const retried = await api("POST", `/api/projects/prj_gh/webhook-events/${event.id}/retry`, {});
      expect(retried).toMatchObject({ status: 200, body: { status: "processed" } });
    }
    expect(await tasks()).toHaveLength(1);
  });

  it("does not let an older event undo a newer one", async () => {
    await deliver("issues", { action: "opened", issue: issue({ updated_at: "2026-12-01T10:00:00Z" }) }, "d-1");
    await deliver(
      "issues",
      { action: "closed", issue: issue({ state: "closed", updated_at: "2026-12-01T12:00:00Z" }) },
      "d-3",
    );
    const late = await deliver(
      "issues",
      { action: "edited", issue: issue({ title: "Crash (old)", updated_at: "2026-12-01T11:00:00Z" }) },
      "d-2",
    );
    expect(late.status).toBe(202);
    expect(await tasks()).toEqual([expect.objectContaining({ status: "st_shipped", title: "Crash" })]);
    const skipped = (await db.all("SELECT status, error FROM webhook_events WHERE external_id = 'd-2'")) as any[];
    expect(skipped).toEqual([{ status: "skipped", error: "older_than_applied" }]);
  });

  it("queues only the event's id, so a payload past 128 KB still goes through", async () => {
    const queue = createTestQueue();
    const sent = queue.sent;
    env = { ...env, PROJECTFLARE_QUEUE: queue.binding };
    // GitHub keeps an issue body to 65,536 characters: in Japanese, about 180 KB.
    const long = "あ".repeat(60_000);
    expect((await deliver("issues", { action: "opened", issue: issue({ body: long }) }, "d-big")).status).toBe(202);
    expect(sent).toHaveLength(1);
    expect(JSON.stringify(sent[0]).length).toBeLessThan(1000);
    const [message] = await deliverQueue(env, [queueMessage("m1", sent[0])]);
    expect(message.retry).not.toHaveBeenCalled();
    expect(message.ack).toHaveBeenCalledOnce();
    expect((await tasks())[0]?.description).toBe(long);
  });

  it("lets one consumer at a time handle a GitHub event redelivered while still queued", async () => {
    const queue = createTestQueue();
    const sent = queue.sent;
    env = { ...env, PROJECTFLARE_QUEUE: queue.binding };
    const payload = { action: "opened", issue: issue() };
    await deliver("issues", payload, "d-race");
    // GitHub's "Redeliver" before the first message was handled: a second message for the same event.
    expect((await deliver("issues", payload, "d-race")).body).toMatchObject({ duplicate: true });
    expect(sent).toHaveLength(2);
    expect(sent[0].eventId).toBe(sent[1].eventId);
    const message = queueMessage;
    // Only the two GitHub messages (a made task's follow-ups go to the queue too).
    const messages = [message("m1", sent[0]), message("m2", sent[1])];
    await Promise.all(messages.map((one) => deliverQueue(env, [one])));
    expect(await tasks()).toHaveLength(1);
    // The other found it taken (retried) or finished (acknowledged); none is recorded as failed.
    for (const one of messages) expect(one.ack.mock.calls.length + one.retry.mock.calls.length).toBe(1);
    expect(messages.filter((one) => one.ack.mock.calls.length)).not.toHaveLength(0);
    expect(await db.all("SELECT message_id FROM queue_failures")).toEqual([]);
    expect(await db.all("SELECT status FROM webhook_events WHERE external_id = 'd-race'")).toEqual([
      { status: "processed" },
    ]);
    // A retried message, handled later, finds the event finished.
    for (const one of messages.filter((candidate) => candidate.retry.mock.calls.length)) {
      const [again] = await deliverQueue(env, [message("again", one.body)]);
      expect(again.ack).toHaveBeenCalledOnce();
    }
    expect(await tasks()).toHaveLength(1);
  });

  it("retries a message whose event another consumer holds, without recording a failure", async () => {
    const queue = createTestQueue();
    const sent = queue.sent;
    env = { ...env, PROJECTFLARE_QUEUE: queue.binding };
    await deliver("issues", { action: "opened", issue: issue() }, "d-held");
    const events = createWebhookEventRepository(env);
    expect(await events.transition(sent[0].eventId, claimWebhookEvent(new Date().toISOString()))).toBe(true);
    // Queued again (a redelivery) does not take the event from its consumer.
    await events.transition(sent[0].eventId, requeueWebhookEvent());
    const [held] = await deliverQueue(env, [queueMessage("m1", sent[0])]);
    expect(held.ack).not.toHaveBeenCalled();
    expect(held.retry).toHaveBeenCalledWith({ delaySeconds: 30 });
    expect(await tasks()).toHaveLength(0);
    expect(await db.all("SELECT message_id FROM queue_failures")).toEqual([]);
    expect(await db.all("SELECT status FROM webhook_events WHERE external_id = 'd-held'")).toEqual([
      { status: "processing" },
    ]);

    // A consumer that died: past the lease another one takes the event.
    const later = new Date(Date.now() + 6 * 60 * 1000);
    expect(
      await events.transition(sent[0].eventId, claimWebhookEvent(new Date(Date.now() + 60 * 1000).toISOString())),
    ).toBe(false);
    expect(await events.transition(sent[0].eventId, claimWebhookEvent(later.toISOString()))).toBe(true);
    await db.exec("UPDATE webhook_events SET status = 'processed' WHERE external_id = 'd-held'");
    // Finished: nobody takes it again, however late.
    expect(
      await events.transition(sent[0].eventId, claimWebhookEvent(new Date(Date.now() + 60 * 60 * 1000).toISOString())),
    ).toBe(false);
  });

  it("answers a generic webhook sent again with the same Idempotency-Key with the task it made", async () => {
    const endpoint = await api("POST", "/api/projects/prj_gh/webhook-endpoints", { name: "Alerts" });
    const send = (key: string | null, title: string) =>
      api(
        "POST",
        `/api/webhooks/generic/${endpoint.body.id}`,
        { title },
        {
          authorization: `Bearer ${endpoint.body.token}`,
          ...(key ? { "idempotency-key": key } : {}),
        },
      );
    const first = await send("order-1", "Order 1");
    const again = await send("order-1", "Order 1");
    expect(first).toMatchObject({ status: 202, body: { duplicate: false } });
    expect(again).toMatchObject({ status: 202, body: { duplicate: true, task: { id: first.body.task.id } } });
    // Another key, or none, is another task (as before).
    await send("order-2", "Order 2");
    await send(null, "No key");
    await send(null, "No key");
    const made = (await db.all("SELECT title FROM tasks WHERE project_id = 'prj_gh' ORDER BY title")) as any[];
    expect(made.map((row) => row.title)).toEqual(["No key", "No key", "Order 1", "Order 2"]);
    const event = (await db.get(
      "SELECT endpoint_id, status, task_id FROM webhook_events WHERE external_id = 'order-1'",
    )) as any;
    expect(event).toEqual({ endpoint_id: endpoint.body.id, status: "processed", task_id: first.body.task.id });
  });
  it("answers 409 to a generic webhook sent again while the first is still making its task", async () => {
    const endpoint = await api("POST", "/api/projects/prj_gh/webhook-endpoints", { name: "Alerts" });
    const send = (title: string) =>
      api(
        "POST",
        `/api/webhooks/generic/${endpoint.body.id}`,
        { title },
        { authorization: `Bearer ${endpoint.body.token}`, "idempotency-key": "order-9" },
      );
    const first = await send("Order 9");
    expect(first.status).toBe(202);
    // As while the first request is still running: its event is kept, no task has been written yet.
    await db.exec(`
      DELETE FROM tasks WHERE id = '${first.body.task.id}';
      UPDATE webhook_events SET status = 'queued', task_id = NULL, processed_at = NULL WHERE external_id = 'order-9';
    `);
    const madeTasks = () => db.get("SELECT COUNT(*) AS n FROM tasks WHERE project_id = 'prj_gh'");
    expect(await send("Order 9")).toEqual({ status: 409, body: { error: "webhook_event_in_progress" } });
    expect(await send("Order 9")).toEqual({ status: 409, body: { error: "webhook_event_in_progress" } });
    expect(await madeTasks()).toEqual({ n: 0 });
    expect(await db.get("SELECT status FROM webhook_events WHERE external_id = 'order-9'")).toEqual({
      status: "queued",
    });

    // Once the first attempt has failed, the sender's repeat makes the task.
    await db.exec("UPDATE webhook_events SET status = 'failed' WHERE external_id = 'order-9'");
    expect(await send("Order 9")).toMatchObject({
      status: 202,
      body: { duplicate: false, task: { title: "Order 9" } },
    });
    expect(await madeTasks()).toEqual({ n: 1 });
  });
});
