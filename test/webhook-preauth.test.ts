import { beforeEach, describe, expect, it } from "vitest";
import worker from "../packages/cloudflare/src";
import type { Env } from "../packages/cloudflare/src/infrastructure/cloudflare/env";
import { createTestDatabase } from "./support/databases";

/** A chunked body (no Content-Length) of `chunks` chunks of `size` bytes, which counts how many were read. */
function chunkedBody(chunks: number, size: number, fill = 0x20) {
  const read = { chunks: 0 };
  const body = new ReadableStream<Uint8Array>({
    pull(controller) {
      if (read.chunks === chunks) return controller.close();
      read.chunks += 1;
      controller.enqueue(new Uint8Array(size).fill(fill));
    },
  });
  return { body, read };
}

const chunkedRequest = (url: string, body: ReadableStream<Uint8Array>, headers: Record<string, string> = {}) =>
  new Request(url, { method: "POST", headers, body, duplex: "half" } as RequestInit);

describe("webhooks before their sender is known", () => {
  let env: Env;
  let endpoint: { id: string; token: string };
  let projectId: string;

  const api = async (path: string, body?: unknown) => {
    const response = await worker.fetch(
      new Request(`http://pf.test${path}`, {
        method: body === undefined ? "GET" : "POST",
        headers: { "CF-Access-Authenticated-User-Email": "owner@example.com", "content-type": "application/json" },
        body: body === undefined ? undefined : JSON.stringify(body),
      }),
      env,
    );
    return { status: response.status, body: (await response.json()) as any };
  };
  const hook = (path: string, body: BodyInit, headers: Record<string, string>, extra: Partial<Env> = {}) =>
    worker.fetch(
      new Request(`http://pf.test/api/webhooks/generic/${path}`, {
        method: "POST",
        headers: { "content-type": "application/json", ...headers },
        body,
      }),
      { ...env, ...extra },
    );

  beforeEach(async () => {
    env = (await createTestDatabase("d1")).env;
    if ((await api("/api/me")).status !== 200) throw new Error("sign-in failed");
    const project = await api("/api/workspaces/ws_demo/projects", { name: "Hooks" });
    projectId = project.body.id;
    endpoint = (await api(`/api/projects/${projectId}/webhook-endpoints`, { name: "Alerts" })).body;
  });

  it("checks the generic webhook's token before it reads the body", async () => {
    const wrong = await hook(endpoint.id, "{broken", { authorization: "Bearer wrong" });
    expect(wrong.status).toBe(401);
    expect(await wrong.json()).toMatchObject({ error: "invalid_webhook_token" });

    const { body, read } = chunkedBody(4, 1024);
    const unread = await worker.fetch(
      chunkedRequest(`http://pf.test/api/webhooks/generic/${endpoint.id}`, body, { authorization: "Bearer wrong" }),
      env,
    );
    expect(unread.status).toBe(401);
    // Only the first chunk is awaited (to tell an empty body); the rest is never read.
    expect(read.chunks).toBeLessThanOrEqual(2);

    // With the right token, a broken body is still the sender's mistake.
    const broken = await hook(endpoint.id, "{broken", { authorization: `Bearer ${endpoint.token}` });
    expect(broken.status).toBe(400);
    expect(await broken.json()).toMatchObject({ error: "invalid_json" });
    const ok = await hook(endpoint.id, JSON.stringify({ title: "From a hook" }), {
      "x-projectflare-token": endpoint.token,
    });
    expect(ok.status).toBe(202);
  });

  it("refuses the legacy project URL unless GENERIC_WEBHOOK_PROJECT_URLS is true", async () => {
    const body = JSON.stringify({ title: "Legacy" });
    const off = await hook(projectId, body, { authorization: `Bearer ${endpoint.token}` });
    expect(off.status).toBe(401);
    expect(await off.json()).toMatchObject({ error: "invalid_webhook_token" });
    expect(
      (
        await hook(
          projectId,
          body,
          { authorization: `Bearer ${endpoint.token}` },
          { GENERIC_WEBHOOK_PROJECT_URLS: "false" },
        )
      ).status,
    ).toBe(401);

    const on = await hook(
      projectId,
      body,
      { authorization: `Bearer ${endpoint.token}` },
      { GENERIC_WEBHOOK_PROJECT_URLS: "true" },
    );
    expect(on.status).toBe(202);
    expect(await on.json()).toMatchObject({ accepted: true, task: { title: "Legacy" } });
    const wrong = await hook(
      projectId,
      body,
      { authorization: "Bearer wrong" },
      { GENERIC_WEBHOOK_PROJECT_URLS: "true" },
    );
    expect(wrong.status).toBe(401);
  });

  it("refuses a chunked webhook body past 2 MiB with 413 once the token is valid", async () => {
    const { body, read } = chunkedBody(40, 64 * 1024);
    const response = await worker.fetch(
      chunkedRequest(`http://pf.test/api/webhooks/generic/${endpoint.id}`, body, {
        authorization: `Bearer ${endpoint.token}`,
        "content-type": "application/json",
      }),
      env,
    );
    expect(response.status).toBe(413);
    expect(await response.json()).toMatchObject({ error: "request_too_large", limit: 2 * 1024 * 1024 });
    // Cut off at the limit, not read to the end.
    expect(read.chunks).toBeLessThan(40);
  });

  it("refuses the GitHub webhook without a secret before it reads the body or the settings", async () => {
    const { body, read } = chunkedBody(4, 1024);
    const response = await worker.fetch(
      chunkedRequest("http://pf.test/api/github/webhook", body, { "x-github-event": "issues" }),
      // No database: reading the instance settings is not needed to refuse.
      {},
    );
    expect(response.status).toBe(503);
    expect(await response.json()).toMatchObject({ error: "github_webhook_secret_not_configured" });
    expect(read.chunks).toBeLessThanOrEqual(2);
  });
});

describe("a chunked body before sign-in", () => {
  it("is not buffered for a caller who is refused at sign-in", async () => {
    const { body, read } = chunkedBody(64, 256 * 1024);
    const response = await worker.fetch(
      chunkedRequest("http://pf.test/api/tasks/tsk_x/attachments", body, { "content-type": "multipart/form-data" }),
      {},
    );
    expect(response.status).toBe(401);
    expect(read.chunks).toBeLessThanOrEqual(2);
  });

  it("is refused with 413 past its limit when a signed-in route reads it", async () => {
    const env = (await createTestDatabase("d1")).env;
    const { body } = chunkedBody(80, 64 * 1024, 0x61);
    const response = await worker.fetch(
      chunkedRequest("http://pf.test/api/workspaces/ws_demo/projects", body, {
        "CF-Access-Authenticated-User-Email": "owner@example.com",
        "content-type": "application/json",
      }),
      env,
    );
    expect(response.status).toBe(413);
    expect(await response.json()).toMatchObject({ error: "request_too_large", limit: 4 * 1024 * 1024 });
  });

  it("is passed on whole when it is under its limit", async () => {
    const env = (await createTestDatabase("d1")).env;
    const json = new TextEncoder().encode(JSON.stringify({ name: "Chunked" }));
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(json.slice(0, 5));
        controller.enqueue(json.slice(5));
        controller.close();
      },
    });
    const response = await worker.fetch(
      chunkedRequest("http://pf.test/api/workspaces/ws_demo/projects", body, {
        "CF-Access-Authenticated-User-Email": "owner@example.com",
        "content-type": "application/json",
      }),
      env,
    );
    expect(response.status).toBe(201);
    expect(await response.json()).toMatchObject({ name: "Chunked" });
  });
});
