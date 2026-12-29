import { beforeEach, describe, expect, it, vi } from "vitest";
import worker from "../packages/cloudflare/src";
import type { Env } from "../packages/cloudflare/src/infrastructure/cloudflare/env";
import { forgetInstanceSettings } from "../packages/cloudflare/src/infrastructure/database/repositories/instance-settings-repository";
import { createTestDatabase, type TestDatabase, testDialects } from "./support/databases";
import { seedProjects } from "./support/seed";

const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0, 0, 0, 0, 0]);
const secret = "control-plane-secret";

/** An R2 bucket in memory, to see what is stored and removed. */
function memoryBucket() {
  const objects = new Map<string, Uint8Array>();
  return {
    objects,
    binding: {
      put: async (key: string, body: ArrayBuffer) => {
        objects.set(key, new Uint8Array(body));
      },
      get: async () => null,
      delete: async (key: string) => {
        objects.delete(key);
      },
    } as unknown as R2Bucket,
  };
}

describe.each(testDialects)("instance limits and read-only on %s", (dialect) => {
  let db: TestDatabase;
  let env: Env;
  let bucket: ReturnType<typeof memoryBucket>;

  const call = (method: string, path: string, body?: unknown, email = "owner@example.com", headers = {}) =>
    worker.fetch(
      new Request(`http://pf.test${path}`, {
        method,
        headers: {
          "CF-Access-Authenticated-User-Email": email,
          ...(body !== undefined && !(body instanceof FormData) ? { "content-type": "application/json" } : {}),
          ...headers,
        },
        body: body instanceof FormData ? body : body === undefined ? undefined : JSON.stringify(body),
      }),
      env,
    );
  const createProject = (name: string) => call("POST", "/api/workspaces/ws_demo/projects", { name });
  const setLimits = async (limits: Record<string, number>) => {
    await db.exec(
      `INSERT INTO instance_settings (id, limits_json) VALUES ('instance', '${JSON.stringify(limits)}') ON CONFLICT (id) DO UPDATE SET limits_json = excluded.limits_json`,
    );
    forgetInstanceSettings(env);
  };
  const count = async (table: string) => Number((await db.get<{ n: number }>(`SELECT COUNT(*) AS n FROM ${table}`))?.n);
  const upload = (bytes: Uint8Array) => {
    const form = new FormData();
    form.set("file", new File([bytes as BlobPart], "x.png", { type: "image/png" }));
    return call("POST", "/api/tasks/t1/attachments", form);
  };

  beforeEach(async () => {
    bucket = memoryBucket();
    db = await createTestDatabase(dialect, { FILES: bucket.binding });
    env = db.env;
    await call("GET", "/api/me");
    await seedProjects(db, { id: "p1", name: "P", slug: "p1" });
    await db.exec(`
      INSERT INTO tasks (id, project_id, title, status) VALUES ('t1', 'p1', 'T', 'todo');
    `);
  });

  it("changes nothing without settings", async () => {
    for (const name of ["A", "B", "C"]) expect((await createProject(name)).status).toBe(201);
    expect((await upload(png)).status).toBe(201);
    await expect((await call("GET", "/api/system/instance")).json()).resolves.toEqual({
      limits: {},
      state: "active",
      stateReason: null,
    });
  });

  it("refuses projects past the limit, also when created at the same moment", async () => {
    await setLimits({ maxProjects: (await count("projects")) + 1 });
    expect((await createProject("One more")).status).toBe(201);
    const refused = await createProject("Too many");
    expect(refused.status).toBe(409);
    await expect(refused.json()).resolves.toMatchObject({ error: "limit_reached", limit: "maxProjects" });

    await setLimits({ maxProjects: (await count("projects")) + 1 });
    const results = await Promise.all(["X", "Y", "Z"].map((name) => createProject(name)));
    expect(results.filter((response) => response.status === 201).length).toBeLessThanOrEqual(1);
    const max = JSON.parse(
      (await db.get<{ limits_json: string }>("SELECT limits_json FROM instance_settings"))!.limits_json,
    ).maxProjects;
    expect(await count("projects")).toBeLessThanOrEqual(max);
  });

  it("keeps an invitation open past the member limit, and the invitee still signs in", async () => {
    const invited = await call("POST", "/api/workspaces/ws_demo/invitations", {
      email: "new@example.com",
      role: "member",
    });
    expect(invited.status).toBe(201);
    await setLimits({ maxMembers: 1 });
    expect((await call("GET", "/api/me", undefined, "new@example.com")).status).toBe(200);
    expect(await db.get("SELECT accepted_at FROM workspace_invitations WHERE email = 'new@example.com'")).toEqual({
      accepted_at: null,
    });
    await setLimits({ maxMembers: 2 });
    expect((await call("GET", "/api/me", undefined, "new@example.com")).status).toBe(200);
    expect(await count("workspace_members")).toBe(2);
  });

  it("refuses attachments over the file and storage limits, and removes the stored file", async () => {
    await setLimits({ maxAttachmentBytes: 8 });
    const big = await upload(png);
    expect(big.status).toBe(409);
    await expect(big.json()).resolves.toMatchObject({ error: "limit_reached", limit: "maxAttachmentBytes" });
    expect(bucket.objects.size).toBe(0);

    await setLimits({ maxStorageBytes: png.byteLength + 4 });
    expect((await upload(png)).status).toBe(201);
    const full = await upload(png);
    expect(full.status).toBe(409);
    await expect(full.json()).resolves.toMatchObject({ limit: "maxStorageBytes" });
    expect(bucket.objects.size).toBe(1);
    expect(await count("attachments")).toBe(1);
  });

  it("stops changes while read-only, keeps reads and exports, and resumes", async () => {
    const stopped = await call("PUT", "/api/system/state", { state: "read_only", reason: "moving" });
    await expect(stopped.json()).resolves.toMatchObject({ state: "read_only", stateReason: "moving" });

    const refused = await createProject("During maintenance");
    expect(refused.status).toBe(503);
    await expect(refused.json()).resolves.toMatchObject({ error: "instance_read_only" });
    expect((await call("PATCH", "/api/tasks/t1", { title: "Changed" })).status).toBe(503);
    expect((await call("GET", "/api/projects/p1/tasks")).status).toBe(200);
    expect((await call("POST", "/api/projects/p1/export")).status).toBe(200);
    expect((await upload(png)).status).toBe(503);
    expect(bucket.objects.size).toBe(0);
    const webhook = await worker.fetch(
      new Request("http://pf.test/api/webhooks/generic/p1", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ title: "From outside" }),
      }),
      env,
    );
    expect(webhook.status).toBe(503);
    expect(await db.get("SELECT title FROM tasks WHERE id = 't1'")).toEqual({ title: "T" });

    // Queue: work the database holds is acknowledged (cron redoes it after), the rest waits in the queue.
    const message = (type: string) => ({
      id: type,
      attempts: 1,
      body: { type, id: "o1", eventId: "e1", eventName: "issues" },
      ack: vi.fn(),
      retry: vi.fn(),
    });
    const outbox = message("outbox.dispatch");
    const github = message("github.webhook");
    await worker.queue({ queue: "projectflare-events", messages: [outbox, github] } as never, env);
    expect(outbox.ack).toHaveBeenCalled();
    expect(github.retry).toHaveBeenCalledWith({ delaySeconds: 300 });
    expect(github.ack).not.toHaveBeenCalled();

    expect((await call("PUT", "/api/system/state", { state: "active" })).status).toBe(200);
    expect((await createProject("After")).status).toBe(201);
  });

  it("lets only the control plane set limits and the state of a managed instance", async () => {
    const managed = {
      ...env,
      AUTH_MODE: "managed",
      MANAGED_INSTANCE_ID: "inst_a",
      OIDC_ISSUER: "https://idp.example.com/",
      OIDC_AUDIENCE: "projectflare",
      OIDC_JWKS_URL: "https://idp.example.com/jwks.json",
      PROVISIONING_SECRET: secret,
    } as Env;
    const asControlPlane = (method: string, path: string, body?: unknown, key = secret) =>
      worker.fetch(
        new Request(`http://pf.test${path}`, {
          method,
          headers: { authorization: `Bearer ${key}`, "content-type": "application/json" },
          body: body === undefined ? undefined : JSON.stringify(body),
        }),
        managed,
      );
    expect((await asControlPlane("PUT", "/api/system/limits", { limits: { maxProjects: 5 } }, "wrong")).status).toBe(
      503,
    );
    expect((await asControlPlane("PUT", "/api/system/limits", { limits: { maxSeats: 5 } })).status).toBe(400);
    expect((await asControlPlane("PUT", "/api/system/limits", { limits: { maxProjects: -1 } })).status).toBe(400);
    const limits = await asControlPlane("PUT", "/api/system/limits", { limits: { maxProjects: 5, maxMembers: 10 } });
    await expect(limits.json()).resolves.toMatchObject({ limits: { maxProjects: 5, maxMembers: 10 }, state: "active" });
    const state = await asControlPlane("PUT", "/api/system/state", { state: "read_only", reason: "export" });
    await expect(state.json()).resolves.toMatchObject({ state: "read_only", limits: { maxProjects: 5 } });
    await expect((await asControlPlane("GET", "/api/system/state")).json()).resolves.toMatchObject({
      state: "read_only",
    });
    // The settings apply to the database, whatever the mode: a self-hosted admin sees them.
    await expect((await call("GET", "/api/system/instance")).json()).resolves.toMatchObject({ state: "read_only" });
  });

  it("counts wrong control-plane secrets against the caller's address", async () => {
    const keys: string[] = [];
    let allowed = true;
    const managed = {
      ...env,
      AUTH_MODE: "managed",
      MANAGED_INSTANCE_ID: "inst_a",
      OIDC_ISSUER: "https://idp.example.com/",
      OIDC_AUDIENCE: "projectflare",
      OIDC_JWKS_URL: "https://idp.example.com/jwks.json",
      PROVISIONING_SECRET: secret,
      RATE_LIMITER: { limit: async ({ key }: { key: string }) => (keys.push(key), { success: allowed }) },
    } as unknown as Env;
    const send = (path: string, key: string) =>
      worker.fetch(
        new Request(`http://pf.test${path}`, {
          headers: { authorization: `Bearer ${key}`, "cf-connecting-ip": "203.0.113.9" },
        }),
        managed,
      );
    expect((await send("/api/system/state", secret)).status).toBe(200);
    expect(keys).toEqual([]);
    for (const path of ["/api/system/diagnostics", "/api/system/limits", "/api/system/state"]) {
      expect((await send(path, "wrong")).status).toBe(503);
    }
    expect(keys).toEqual(Array(3).fill("pf.test:system:203.0.113.9"));
    allowed = false;
    expect((await send("/api/system/state", "wrong")).status).toBe(429);
  });
});
