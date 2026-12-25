import { beforeEach, describe, expect, it, vi } from "vitest";
import worker from "../packages/cloudflare/src";
import type { Env } from "../packages/cloudflare/src/infrastructure/cloudflare/env";
import { createTestDatabase, type TestDatabase, testDialects } from "./support/databases";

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
  const tasks = async () => (await db.all("SELECT * FROM tasks WHERE github_issue_url = ?", issueUrl)) as any[];
  const comments = async () => (await db.all("SELECT body FROM task_comments ORDER BY created_at, body")) as any[];
  const notifications = async (title: string) =>
    ((await db.all("SELECT id FROM notifications WHERE project_id = 'prj_gh' AND title = ?", title)) as any[]).length;

  beforeEach(async () => {
    db = await createTestDatabase(dialect);
    env = { ...db.env, AUTH_MODE: "development" } as Env;
    if ((await api("GET", "/api/me")).status !== 200) throw new Error("sign-in failed");
    await db.exec(`
    INSERT INTO projects (id, workspace_id, name, slug, key) VALUES ('prj_gh', 'ws_demo', 'GitHub', 'github', 'GH');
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
    const sent: any[] = [];
    env = { ...env, PROJECTFLARE_QUEUE: { send: async (body: unknown) => void sent.push(body) } as never };
    // GitHub keeps an issue body to 65,536 characters: in Japanese, about 180 KB.
    const long = "あ".repeat(60_000);
    expect((await deliver("issues", { action: "opened", issue: issue({ body: long }) }, "d-big")).status).toBe(202);
    expect(sent).toHaveLength(1);
    expect(JSON.stringify(sent[0]).length).toBeLessThan(1000);
    const message = { id: "m1", body: sent[0], attempts: 1, timestamp: new Date(), ack: vi.fn(), retry: vi.fn() };
    await worker.queue!(
      { queue: "projectflare-events", messages: [message], ackAll: vi.fn(), retryAll: vi.fn() } as never,
      env,
    );
    expect(message.retry).not.toHaveBeenCalled();
    expect(message.ack).toHaveBeenCalledOnce();
    expect((await tasks())[0]?.description).toBe(long);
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
});
