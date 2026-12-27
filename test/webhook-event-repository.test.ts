import { beforeEach, describe, expect, it } from "vitest";
import worker from "../packages/cloudflare/src";
import type { Env } from "../packages/cloudflare/src/infrastructure/cloudflare/env";
import { createWebhookEventRepository } from "../packages/cloudflare/src/infrastructure/database/repositories/webhook-event-repository";
import {
  claimWebhookEvent,
  failWebhookEvent,
  finishWebhookEvent,
  finishedWebhookStatuses,
  receiveWebhookEvent,
  requeueWebhookEvent,
} from "../packages/core/src/domain/webhook";
import type { WebhookEventRepository } from "../packages/core/src/ports/webhook-events";
import { createTestDatabase, type TestDatabase, testDialects } from "./support/databases";

/** The `WebhookEventRepository` contract, as core relies on it, on each database. */
describe.each(testDialects)("webhook event repository on %s", (dialect) => {
  let db: TestDatabase;
  let events: WebhookEventRepository;
  const event = (id: string, fields: Partial<Parameters<typeof receiveWebhookEvent>[0]> = {}) =>
    receiveWebhookEvent(
      {
        id,
        source: "github",
        scope: "",
        externalId: id,
        projectId: "prj_ev",
        endpointId: null,
        eventType: "issues.opened",
        payload: "{}",
        ...fields,
      },
      "2026-12-01T00:00:00.000Z",
    );
  const status = async (id: string) =>
    (await db.get<{ status: string; error: string | null; task_id: string | null }>(
      "SELECT status, error, task_id FROM webhook_events WHERE id = ?",
      id,
    )) ?? null;

  beforeEach(async () => {
    db = await createTestDatabase(dialect);
    const env = { ...db.env, AUTH_MODE: "development" } as Env;
    const me = await worker.fetch(
      new Request("http://pf.test/api/me", { headers: { "CF-Access-Authenticated-User-Email": "o@example.com" } }),
      env,
    );
    if (me.status !== 200) throw new Error("sign-in failed");
    await db.exec(`
    INSERT INTO projects (id, workspace_id, name, slug, key) VALUES ('prj_ev', 'ws_demo', 'Events', 'events', 'EV');
    INSERT INTO webhook_endpoints (id, project_id, name, secret_hash) VALUES ('ep_1', 'prj_ev', 'A', 'h');
  `);
    events = createWebhookEventRepository(env);
  });

  it("keeps an event once per sender's id within source and scope, and always one without an id", async () => {
    const first = await events.insertOnce(event("e1", { externalId: "d-1" }));
    expect(first).toMatchObject({ repeat: false, event: { id: "e1", status: "queued", project_id: "prj_ev" } });
    expect(await events.insertOnce(event("e2", { externalId: "d-1" }))).toMatchObject({
      repeat: true,
      event: { id: "e1" },
    });
    expect((await events.insertOnce(event("e3", { externalId: "d-1", scope: "ws_other" }))).repeat).toBe(false);
    expect((await events.insertOnce(event("e4", { externalId: null }))).repeat).toBe(false);
    expect((await events.insertOnce(event("e5", { externalId: null }))).repeat).toBe(false);
    expect(await events.find("e2")).toBeNull();
  });

  it("applies a transition only while its condition holds", async () => {
    await events.insertOnce(event("e1"));
    const now = "2026-12-01T10:00:00Z";
    expect(await events.transition("e1", claimWebhookEvent(now))).toBe(true);
    expect(await events.find("e1")).toMatchObject({ status: "processing", processed_at: "2026-12-01 10:00:00" });
    // Held: neither taken again within the lease nor queued again.
    expect(await events.transition("e1", claimWebhookEvent("2026-12-01T10:04:00Z"))).toBe(false);
    expect(await events.transition("e1", requeueWebhookEvent())).toBe(false);
    // Past the lease: taken again.
    expect(await events.transition("e1", claimWebhookEvent("2026-12-01T10:06:00Z"))).toBe(true);
    expect(await events.transition("e1", failWebhookEvent(new Error("boom"), now))).toBe(true);
    expect(await status("e1")).toEqual({ status: "failed", error: "boom", task_id: null });
    expect(await events.transition("e1", requeueWebhookEvent())).toBe(true);
    expect(await status("e1")).toEqual({ status: "queued", error: null, task_id: null });
    expect(await events.transition("e1", finishWebhookEvent({ status: "processed", taskId: "tsk_1" }, now))).toBe(true);
    // Finished: nobody takes it again, however late.
    expect(await events.transition("e1", claimWebhookEvent("2027-01-01T00:00:00Z"))).toBe(false);
    expect(await events.transition("e1", requeueWebhookEvent())).toBe(false);
    expect(await status("e1")).toEqual({ status: "processed", error: null, task_id: "tsk_1" });
    // Skipped keeps the task it had, with the reason.
    expect(await events.transition("e1", finishWebhookEvent({ status: "skipped", reason: "older" }, now))).toBe(true);
    expect(await status("e1")).toEqual({ status: "skipped", error: "older", task_id: "tsk_1" });
    expect(await events.transition("missing", requeueWebhookEvent())).toBe(false);
  });

  it("lists a project's events newest first and the oldest of a kind", async () => {
    for (const id of ["e1", "e2", "e3"]) await events.insertOnce(event(id));
    await db.exec(`
    UPDATE webhook_events SET created_at = '2026-01-01 00:00:00' WHERE id = 'e1';
    UPDATE webhook_events SET created_at = '2026-01-02 00:00:00' WHERE id = 'e2';
    UPDATE webhook_events SET created_at = '2026-01-03 00:00:00' WHERE id = 'e3';
  `);
    await events.transition("e1", failWebhookEvent("queue_send_failed", new Date().toISOString()));
    await events.transition("e3", failWebhookEvent("queue_send_failed", new Date().toISOString()));
    expect((await events.listByProject("prj_ev", null, 2)).map((one) => one.id)).toEqual(["e3", "e2"]);
    expect((await events.listByProject("prj_ev", "failed", 10)).map((one) => one.id)).toEqual(["e3", "e1"]);
    const oldest = await events.listOldest({ source: "github", status: "failed", error: "queue_send_failed" }, 10);
    expect(oldest.map((one) => one.id)).toEqual(["e1", "e3"]);
    expect(oldest[0]).toMatchObject({ project_id: "prj_ev", payload_json: "{}" });
  });

  it("trims an endpoint to its newest events and deletes by age, status and endpoint", async () => {
    for (let i = 1; i <= 4; i++) {
      await events.insertOnce(event(`g${i}`, { endpointId: "ep_1", source: "generic_webhook", scope: "ep_1" }));
      await db.exec(`UPDATE webhook_events SET created_at = '2026-01-0${i} 00:00:00' WHERE id = 'g${i}'`);
    }
    await events.trimEndpoint("ep_1", 2);
    const ids = async () =>
      (await db.all<{ id: string }>("SELECT id FROM webhook_events ORDER BY id")).map((r) => r.id);
    expect(await ids()).toEqual(["g3", "g4"]);

    await events.transition("g3", finishWebhookEvent({ status: "processed" }, new Date().toISOString()));
    await events.deleteReceivedBefore("2026-01-05T00:00:00Z", { notIn: finishedWebhookStatuses });
    expect(await ids()).toEqual(["g3"]);
    await events.deleteReceivedBefore("2026-01-03T00:00:00Z", { in: finishedWebhookStatuses });
    expect(await ids()).toEqual(["g3"]);
    await events.deleteReceivedBefore("2026-01-04T00:00:00Z", { in: finishedWebhookStatuses });
    expect(await ids()).toEqual([]);

    await events.insertOnce(event("g5", { endpointId: "ep_1", eventType: "generic.task.create" }));
    await events.insertOnce(event("g6", { eventType: "generic.task.create" }));
    await events.insertOnce(event("h1"));
    await events.deleteWithoutEndpoint("generic.task.create");
    expect(await ids()).toEqual(["g5", "h1"]);
    await events.deleteByEndpoint("ep_1");
    expect(await ids()).toEqual(["h1"]);
  });
});
