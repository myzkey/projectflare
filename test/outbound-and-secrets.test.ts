import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import worker from "../packages/cloudflare/src";
import type { Env } from "../packages/cloudflare/src/infrastructure/cloudflare/env";
import { postToUserUrl } from "../packages/cloudflare/src/infrastructure/cloudflare/outbound";
import { checkOutboundUrl, isPublicUrl, maskedUrl } from "../packages/core/src/domain/outbound-url";
import { createTestDatabase, type TestDatabase, testDialects } from "./support/databases";

afterEach(() => vi.unstubAllGlobals());

describe("URLs that requests are sent to", () => {
  it.each([
    "https://hooks.slack.com/services/T/B/x",
    "https://example.com:8443/hook?token=1",
    "https://xn--eckwd4c7c.example/",
  ])("allows %s", (url) => expect(checkOutboundUrl(` ${url} `, "bad")).toBe(url));

  it.each([
    "https://169.254.169.254/latest/meta-data",
    "https://127.0.0.1/",
    "https://0x7f.1/",
    "https://2130706433/",
    "https://10.0.0.8/",
    "https://[::1]/",
    "https://[::ffff:127.0.0.1]/",
    "https://localhost/",
    "https://app.localhost/",
    "https://localhost./",
    "https://db.internal/",
    "https://printer.local./",
    "https://intranet/",
    "https://user:pass@example.com/",
    "ftp://example.com/",
    "file:///etc/passwd",
    "javascript:alert(1)",
    "",
  ])("refuses %s", (url) => {
    expect(isPublicUrl(url)).toBe(false);
    expect(() => checkOutboundUrl(url, "bad")).toThrow("bad");
  });

  it("needs https, to be saved and to be sent to", () => {
    expect(() => checkOutboundUrl("http://example.com/", "bad")).toThrow("bad");
    expect(isPublicUrl("http://example.com/")).toBe(false);
  });

  it("shows only the host of a saved URL", () => {
    expect(maskedUrl("https://hooks.slack.com/services/T/B/secret?x=1")).toBe("https://hooks.slack.com/…");
    expect(maskedUrl("not a url secret")).toBe("…");
  });
});

describe("postToUserUrl", () => {
  const answer = (status: number) => {
    const fetcher = vi.fn(async (_url: string, _init: RequestInit) => new Response(null, { status }));
    vi.stubGlobal("fetch", fetcher);
    return fetcher;
  };

  it("does not follow redirects and limits how long it waits", async () => {
    const fetcher = answer(200);
    await postToUserUrl("https://example.com/", {});
    expect(fetcher.mock.calls[0]?.[1]).toMatchObject({ redirect: "manual", signal: expect.any(AbortSignal) });
  });

  it.each([200, 204, 302, 303])("takes %i as delivered", async (status) => {
    answer(status);
    await expect(postToUserUrl("https://example.com/", {})).resolves.toBeUndefined();
  });

  it.each([301, 307, 308, 404, 500])("takes %i as failed", async (status) => {
    answer(status);
    await expect(postToUserUrl("https://example.com/", {})).rejects.toThrow(`webhook answered ${status}`);
  });

  it("sends nothing to a stored URL that is private or not https", async () => {
    const fetcher = answer(200);
    await expect(postToUserUrl("https://169.254.169.254/", {})).rejects.toThrow("not allowed");
    await expect(postToUserUrl("http://example.com/", {})).rejects.toThrow("not allowed");
    expect(fetcher).not.toHaveBeenCalled();
  });
});

describe.each(testDialects)("secrets of integrations on %s", (dialect) => {
  let db: TestDatabase;
  let env: Env;
  const secret = "https://hooks.slack.com/services/T/B/secret-part";

  const call = (email: string, method: string, path: string, body?: unknown, headers: Record<string, string> = {}) =>
    worker.fetch(
      new Request(`https://pf.test${path}`, {
        method,
        headers: { "CF-Access-Authenticated-User-Email": email, "content-type": "application/json", ...headers },
        body: body === undefined ? undefined : JSON.stringify(body),
      }),
      env,
    );
  const admin = "owner@example.com";
  const viewer = "viewer@example.com";

  beforeEach(async () => {
    db = await createTestDatabase(dialect);
    env = db.env;
    await call(admin, "GET", "/api/me");
    await call(viewer, "GET", "/api/me");
    const user = await db.get("SELECT id FROM users WHERE email = ?", viewer);
    await db.exec(`
      INSERT INTO projects (id, workspace_id, name, slug) VALUES ('p1', 'ws_demo', 'P', 'p1'), ('p2', 'ws_demo', 'Q', 'p2');
      INSERT INTO task_statuses (id, project_id, name, color, position, is_done, is_archived)
        VALUES ('todo', 'p1', 'Todo', '#000000', 1, 0, 0);
      INSERT INTO workspace_members (workspace_id, user_id, role) VALUES ('ws_demo', '${user?.id}', 'member');
      INSERT INTO project_members (project_id, user_id, role) VALUES ('p1', '${user?.id}', 'viewer');
    `);
  });

  it("saves a channel's URL, gives out only its host, and refuses a private one", async () => {
    const path = "/api/projects/p1/notification-channels";
    const created = await call(admin, "POST", path, { name: "Slack", channelType: "slack", targetUrl: secret });
    expect(created.status).toBe(201);
    expect(await created.text()).not.toContain("secret-part");
    expect(await (await call(admin, "GET", path)).text()).not.toContain("secret-part");
    expect(await db.get("SELECT target_url FROM notification_channels")).toEqual({ target_url: secret });
    const refused = await call(admin, "POST", path, { targetUrl: "http://169.254.169.254/x" });
    expect(refused.status).toBe(400);
    expect(await refused.json()).toEqual({ error: "invalid_notification_target_url", field: "targetUrl" });
  });

  it("shows a rule's webhook URL to admins only, and leaves it out of the export", async () => {
    const path = "/api/projects/p1/automations";
    const rule = { name: "R", trigger: { type: "task.created" }, conditions: [] };
    const saved = await call(admin, "POST", path, { ...rule, actions: [{ type: "webhook", url: secret }] });
    expect(saved.status).toBe(201);
    expect(await (await call(admin, "GET", path)).text()).toContain("secret-part");
    const seen = await (await call(viewer, "GET", path)).text();
    expect(seen).toContain("https://hooks.slack.com/…");
    expect(seen).not.toContain("secret-part");
    const exported = await call(admin, "GET", "/api/projects/p1/export/rows?kind=automations");
    expect(exported.status).toBe(200);
    const text = await exported.text();
    expect(text).toContain("hooks.slack.com");
    expect(text).not.toContain("secret-part");
    const inside = await call(admin, "POST", path, {
      ...rule,
      actions: [{ type: "webhook", url: "https://10.0.0.1/" }],
    });
    expect(inside.status).toBe(400);
  });

  it("never shows an endpoint's secret hash, when made or listed", async () => {
    const path = "/api/projects/p1/webhook-endpoints";
    const created = (await (await call(admin, "POST", path, { name: "In" })).json()) as Record<string, unknown>;
    const listed = (await (await call(admin, "GET", path)).json()) as Record<string, unknown>[];
    expect(created.token).toEqual(expect.any(String));
    expect(listed).toEqual([expect.objectContaining({ id: created.id, name: "In" })]);
    for (const shown of [created, ...listed]) {
      expect(Object.keys(shown).filter((key) => /secret|hash/i.test(key))).toEqual([]);
    }
    expect(listed[0]).not.toHaveProperty("token");
  });

  it("stops taking a webhook's token once its endpoint is deleted, by the project's admins only", async () => {
    const path = "/api/projects/p1/webhook-endpoints";
    const endpoint = (await (await call(admin, "POST", path, { name: "In" })).json()) as { id: string; token: string };
    const post = () =>
      call(
        "x@example.com",
        "POST",
        `/api/webhooks/generic/${endpoint.id}`,
        { title: "T" },
        {
          authorization: `Bearer ${endpoint.token}`,
        },
      );
    expect((await post()).status).toBe(202);
    expect((await call(viewer, "DELETE", `${path}/${endpoint.id}`)).status).toBe(403);
    expect((await call(admin, "DELETE", `/api/projects/p2/webhook-endpoints/${endpoint.id}`)).status).toBe(404);
    expect((await call(admin, "DELETE", `${path}/${endpoint.id}`)).status).toBe(200);
    expect((await post()).status).toBe(401);
    // Its events go with it (docs/limits.md).
    expect(await db.all("SELECT id FROM webhook_events")).toHaveLength(0);
  });

  it("deletes a channel of its own project only", async () => {
    const path = "/api/projects/p1/notification-channels";
    const { id } = (await (await call(admin, "POST", path, { targetUrl: secret })).json()) as { id: string };
    expect((await call(admin, "DELETE", `/api/projects/p2/notification-channels/${id}`)).status).toBe(404);
    expect((await call(admin, "DELETE", `${path}/${id}`)).status).toBe(200);
    expect(await db.all("SELECT id FROM notification_channels")).toEqual([]);
  });

  it("logs a dead letter without its content", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const body = { type: "github.webhook", eventId: "e", eventName: "issues", payload: { issue: { body: "private" } } };
    const message = { id: "m1", body, attempts: 1, timestamp: new Date(), ack: vi.fn(), retry: vi.fn() };
    await worker.queue({ queue: "projectflare-events-dlq", messages: [message] } as never, env);
    expect(message.ack).toHaveBeenCalled();
    expect(error.mock.calls.flat().join("\n")).toContain("dead letter m1: github.webhook");
    expect(error.mock.calls.flat().join("\n")).not.toContain("private");
    error.mockRestore();
  });
});
