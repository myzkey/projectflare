import { afterEach, beforeEach, describe, expect, it } from "vitest";
import worker from "../packages/cloudflare/src";
import { purgeWebhookEventsUseCase } from "../packages/core/src/application/usecases/webhook-events";
import { genericWebhookLimits } from "../packages/core/src/domain/webhook";
import type { Env } from "../packages/cloudflare/src/infrastructure/cloudflare/env";
import { createWebhookEventRepository } from "../packages/cloudflare/src/infrastructure/database/repositories/webhook-event-repository";
import { createTestDatabase, type TestDatabase, testDialects } from "./support/databases";

describe.each(testDialects)("what a generic webhook can make the instance keep, on %s", (dialect) => {
  let env: Env;
  let db: TestDatabase;
  let endpoint: { id: string; token: string };

  async function api(method: string, path: string, body?: unknown, headers: Record<string, string> = {}) {
    const response = await worker.fetch(
      new Request(`http://pf.test${path}`, {
        method,
        headers: {
          "CF-Access-Authenticated-User-Email": "owner@example.com",
          "content-type": "application/json",
          ...headers,
        },
        body: body === undefined ? undefined : JSON.stringify(body),
      }),
      env,
    );
    return { status: response.status, body: (await response.json().catch(() => null)) as any };
  }
  const send = (body: Record<string, unknown>, key?: string, to = endpoint) =>
    api("POST", `/api/webhooks/generic/${to.id}`, body, {
      authorization: `Bearer ${to.token}`,
      ...(key ? { "idempotency-key": key } : {}),
    });
  const events = () =>
    db.all<{ id: string; source: string; status: string; payload_json: string; external_id: string | null }>(
      "SELECT id, source, status, payload_json, external_id FROM webhook_events ORDER BY created_at, id",
    );

  beforeEach(async () => {
    db = await createTestDatabase(dialect);
    env = { ...db.env, AUTH_MODE: "development" } as Env;
    if ((await api("GET", "/api/me")).status !== 200) throw new Error("sign-in failed");
    await db.exec(`
    INSERT INTO projects (id, workspace_id, name, slug, key) VALUES ('prj_in', 'ws_demo', 'Intake', 'intake', 'IN');
    INSERT INTO task_statuses (id, project_id, name, color, position, is_done, is_archived) VALUES
      ('st_open', 'prj_in', 'Open', '#64748b', 1, 0, 0);
  `);
    const created = await api("POST", "/api/projects/prj_in/webhook-endpoints", { name: "Alerts" });
    endpoint = { id: created.body.id, token: created.body.token };
  });

  it("refuses a source or Idempotency-Key past its limit and keeps nothing", async () => {
    expect(await send({ title: "t", source: "s".repeat(1_900_000) })).toMatchObject({
      status: 400,
      body: { error: "value_too_long", field: "source" },
    });
    expect(await send({ title: "t" }, "k".repeat(201))).toMatchObject({
      status: 400,
      body: { error: "value_too_long", field: "idempotencyKey" },
    });
    expect(await events()).toEqual([]);
  });

  it("keeps only a short preview of a large body, also for a request that fails", async () => {
    const junk = "x".repeat(1_500_000);
    expect(await send({ title: "t", priority: "x", junk })).toMatchObject({ status: 400 });
    const [failed] = await events();
    expect(failed?.status).toBe("failed");
    expect(failed!.payload_json.length).toBeLessThan(genericWebhookLimits.storedPayloadChars + 200);
    expect(JSON.parse(failed!.payload_json)).toMatchObject({ endpointId: endpoint.id, truncated: true });

    // A short body is kept as it came.
    expect(await send({ title: "Small" })).toMatchObject({ status: 202 });
    expect(JSON.parse((await events()).find((event) => event.status === "processed")!.payload_json)).toEqual({
      endpointId: endpoint.id,
      payload: { title: "Small" },
    });
  });

  it("refuses an external URL past its limit for a webhook, REST and the task row alike", async () => {
    const url = `https://example.com/${"a".repeat(2_000)}`;
    expect(await send({ title: "t", externalUrl: url })).toMatchObject({
      status: 400,
      body: { error: "value_too_long", field: "externalUrl" },
    });
    expect(await api("POST", "/api/projects/prj_in/tasks", { title: "t", source: "s".repeat(101) })).toMatchObject({
      status: 400,
      body: { error: "value_too_long", field: "source" },
    });
    expect(await api("POST", "/api/projects/prj_in/tasks", { title: "t", external_url: url })).toMatchObject({
      status: 400,
      body: { error: "value_too_long", field: "externalUrl" },
    });
    expect(await db.all("SELECT id FROM tasks WHERE project_id = 'prj_in'")).toEqual([]);
  });

  it("answers a repeat with which task was made, not what members changed in it since", async () => {
    const first = await send({ title: "Order 1", description: "From the form" }, "order-1");
    expect(first.status).toBe(202);
    await db.exec(
      `UPDATE tasks SET title = 'Renamed', description = 'Internal notes' WHERE id = '${first.body.task.id}'`,
    );
    const again = await send({ title: "Order 1" }, "order-1");
    expect(again).toEqual({
      status: 202,
      body: {
        accepted: true,
        duplicate: true,
        task: { id: first.body.task.id, taskKey: first.body.task.taskKey, createdAt: first.body.task.createdAt },
      },
    });
    expect(JSON.stringify(again.body)).not.toContain("Internal notes");
  });

  describe("with a small per-endpoint limit", () => {
    const limit = genericWebhookLimits.eventsPerEndpoint;
    beforeEach(() => {
      (genericWebhookLimits as { eventsPerEndpoint: number }).eventsPerEndpoint = 3;
    });
    afterEach(() => {
      (genericWebhookLimits as { eventsPerEndpoint: number }).eventsPerEndpoint = limit;
    });

    it("keeps at most that many events per endpoint, the newest", async () => {
      for (let i = 1; i <= 5; i++) {
        await send({ title: `T${i}`, priority: i % 2 ? "x" : "low" }, `key-${i}`);
        // Each a day apart (all would be the same second): the oldest are the first sent.
        await db.exec(`UPDATE webhook_events SET created_at = '2026-01-0${i} 00:00:00' WHERE external_id = 'key-${i}'`);
      }
      const kept = await events();
      expect(kept.map((event) => event.external_id)).toEqual(["key-3", "key-4", "key-5"]);
    });
  });

  it("deletes an endpoint's events with the endpoint", async () => {
    const other = await api("POST", "/api/projects/prj_in/webhook-endpoints", { name: "Other" });
    await send({ title: "a", priority: "x" });
    await send({ title: "b" });
    await send({ title: "c" }, undefined, { id: other.body.id, token: other.body.token });
    expect(await events()).toHaveLength(3);
    expect((await api("DELETE", `/api/projects/prj_in/webhook-endpoints/${endpoint.id}`)).status).toBeLessThan(300);
    expect(await db.all("SELECT endpoint_id FROM webhook_events")).toEqual([{ endpoint_id: other.body.id }]);
  });

  it("purges failed and stale events after their keeping, finished ones later, and events of deleted endpoints", async () => {
    await db.exec(`
    INSERT INTO webhook_events (id, project_id, source, event_type, payload_json, status, created_at) VALUES
      ('old_failed', 'prj_in', 'github', 'issues', '{}', 'failed', '2026-01-01 00:00:00'),
      ('old_queued', 'prj_in', 'github', 'issues', '{}', 'queued', '2026-01-01 00:00:00'),
      ('old_processed', 'prj_in', 'github', 'issues', '{}', 'processed', '2026-01-01 00:00:00'),
      ('new_failed', 'prj_in', 'github', 'issues', '{}', 'failed', '2026-01-20 00:00:00'),
      ('orphan', NULL, 'generic_webhook', 'generic.task.create', '{}', 'failed', '2026-01-20 00:00:00');
  `);
    // Failed or queued ones before 2026-01-10 go; finished ones before 2025-12-18.
    await purgeWebhookEventsUseCase("2026-01-17T00:00:00.000Z", {
      webhookEvents: createWebhookEventRepository(env),
    });
    const kept = await db.all<{ id: string }>("SELECT id FROM webhook_events ORDER BY id");
    expect(kept.map((row) => row.id)).toEqual(["new_failed", "old_processed"]);
  });
});
