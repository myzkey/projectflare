import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, it } from "vitest";
import worker from "../packages/cloudflare/src";
import type { Env } from "../packages/cloudflare/src/infrastructure/cloudflare/env";
import { bearerSecret } from "../packages/cloudflare/src/presentation/http/token-auth";
import { createTestDatabase, type TestDatabase, testDialects } from "./support/databases";

const signedIn = { "CF-Access-Authenticated-User-Email": "owner@example.com" };

describe.each(testDialects)("requests on %s", (dialect) => {
  let db: TestDatabase;
  let env: Env;

  const send = (method: string, path: string, headers: Record<string, string> = {}, body?: BodyInit) =>
    worker.fetch(new Request(`https://pf.test${path}`, { method, headers: { ...signedIn, ...headers }, body }), env);
  const rename = (headers: Record<string, string>) =>
    send("PATCH", "/api/me", { "content-type": "application/json", ...headers }, JSON.stringify({ name: "New" }));
  const error = async (response: Response) => ((await response.json()) as { error: string }).error;

  beforeEach(async () => {
    db = await createTestDatabase(dialect);
    env = db.env;
    await send("GET", "/api/me");
  });

  it.each([
    [{ "sec-fetch-site": "cross-site", origin: "https://evil.test" }],
    [{ "sec-fetch-site": "same-site", origin: "https://other.pf.test" }],
    [{ origin: "https://evil.test" }],
    [{ origin: "null" }],
  ])("refuses a change sent from another site: %j", async (headers) => {
    const response = await rename(headers as Record<string, string>);
    expect(response.status).toBe(403);
    expect(await error(response)).toBe("cross_site_request");
    expect(await db.get("SELECT name FROM users WHERE email = 'owner@example.com'")).toEqual({ name: "owner" });
  });

  it.each([
    ["the app", { "sec-fetch-site": "same-origin", origin: "https://pf.test" }],
    // The Vite dev server passes requests on under another host.
    ["the app behind a dev proxy", { "sec-fetch-site": "same-origin", origin: "http://localhost:5173" }],
    ["the app in a browser without Sec-Fetch-Site", { origin: "https://pf.test" }],
    ["a script", {}],
  ])("takes a change from %s", async (_who, headers) => {
    expect((await rename(headers as Record<string, string>)).status).toBe(200);
  });

  it("lets a link from another site open the app's data as before", async () => {
    expect((await send("GET", "/api/me", { "sec-fetch-site": "cross-site" })).status).toBe(200);
  });

  it.each(["text/plain", "application/x-www-form-urlencoded", "application/json-evil"])(
    "refuses a JSON body sent as %s",
    async (type) => {
      const response = await rename({ "content-type": type });
      expect(response.status).toBe(415);
      expect(await error(response)).toBe("unsupported_media_type");
    },
  );

  it.each([
    ["a length of 0, as Workers pass it on", { "content-length": "0" }],
    ["no length", {}],
  ])("needs no type for an empty body with %s", async (_what, headers) => {
    const empty = new ReadableStream({ start: (controller) => controller.close() });
    const request = new Request("https://pf.test/api/workspaces/ws_demo/onboarding/welcome", {
      method: "POST",
      headers: { ...signedIn, ...headers } as Record<string, string>,
      body: empty,
      duplex: "half",
    } as RequestInit);
    expect(request.body).not.toBeNull();
    expect((await worker.fetch(request, env)).status).toBe(200);
  });

  it("refuses a body past the limit before it reads it", async () => {
    const response = await rename({ "content-length": String(5 * 1024 * 1024) });
    expect(response.status).toBe(413);
  });

  it("answers a path that is not valid encoding with 404", async () => {
    expect((await send("GET", "/api/projects/%E0%A4%A")).status).toBe(404);
    expect((await send("POST", "/api/webhooks/generic/%E0%A4%A", {}, "{}")).status).toBe(404);
  });

  it("limits each caller by the binding, and nobody without it", async () => {
    const address = { "cf-connecting-ip": "203.0.113.7", "content-type": "application/json" };
    const limitedWays: [string, string][] = [
      ["GET", "/api/me"],
      ["POST", "/api/webhooks/generic/whk"],
      ["POST", "/api/github/webhook"],
      ["POST", "/mcp"],
    ];
    // Without the binding nobody is limited, however often they ask.
    expect(env.RATE_LIMITER).toBeUndefined();
    for (const [method, path] of [...limitedWays, ...limitedWays, ...limitedWays]) {
      const unlimited = await send(method, path, address, method === "POST" ? "{}" : undefined);
      expect(unlimited.status, `${method} ${path}`).not.toBe(429);
    }
    expect((await send("GET", "/api/me")).status).toBe(200);

    const keys: string[] = [];
    env = {
      ...env,
      RATE_LIMITER: { limit: async ({ key }: { key: string }) => (keys.push(key), { success: false }) },
    } as unknown as Env;
    const response = await send("GET", "/api/me");
    expect(response.status).toBe(429);
    expect(response.headers.get("retry-after")).toBe("60");
    expect((await send("POST", "/api/webhooks/generic/whk", address, "{}")).status).toBe(429);
    expect((await send("POST", "/api/github/webhook", address, "{}")).status).toBe(429);
    expect((await send("POST", "/mcp", address, "{}")).status).toBe(429);
    expect((await send("GET", "/api/health")).status).not.toBe(429);
    expect(keys).toEqual([
      expect.stringMatching(/^pf\.test:user:usr_/),
      "pf.test:webhook:203.0.113.7",
      "pf.test:github:203.0.113.7",
      "pf.test:mcp:203.0.113.7",
    ]);
  });

  it("limits a token's caller by address before the token is looked up", async () => {
    const created = await send(
      "POST",
      "/api/workspaces/ws_demo/api-tokens",
      { "content-type": "application/json" },
      JSON.stringify({ name: "cli" }),
    );
    const { token } = (await created.json()) as { token: string };
    const keys: string[] = [];
    const limited = { limit: async ({ key }: { key: string }) => (keys.push(key), { success: false }) };
    env = { ...env, RATE_LIMITER: limited } as unknown as Env;
    const tokenReads = () => db.statements.filter((sql) => /api_tokens/.test(sql)).length;
    db.statements.length = 0;

    const address = { "cf-connecting-ip": "203.0.113.7" };
    // A real token, a wrong one and none are answered alike, and none is looked up.
    const sent: Record<string, string>[] = [
      { authorization: `Bearer ${token}` },
      { authorization: "Bearer pft_wrong" },
      {},
    ];
    for (const headers of sent) {
      const response = await worker.fetch(
        new Request("https://pf.test/api/cli/me", { headers: { ...address, ...headers } }),
        env,
      );
      expect(response.status).toBe(429);
      expect(await error(response)).toBe("rate_limited");
      expect(response.headers.get("retry-after")).toBe("60");
    }
    expect(keys).toEqual(Array(3).fill("pf.test:cli:203.0.113.7"));
    expect(tokenReads()).toBe(0);

    // Within the limit the same request is answered, and only then is the token read.
    env = { ...env, RATE_LIMITER: { limit: async () => ({ success: true }) } } as unknown as Env;
    const allowed = await worker.fetch(
      new Request("https://pf.test/api/cli/me", { headers: { ...address, authorization: `Bearer ${token}` } }),
      env,
    );
    expect(allowed.status).toBe(200);
    expect(tokenReads()).toBeGreaterThan(0);
  });

  it("limits guesses at the backup secret by address, and never its holder", async () => {
    const keys: string[] = [];
    let success = false;
    const limiter = { limit: async ({ key }: { key: string }) => (keys.push(key), { success }) };
    env = { ...env, PROVISIONING_SECRET: "backup-secret", RATE_LIMITER: limiter } as unknown as Env;
    const backup = (authorization?: string) =>
      worker.fetch(
        new Request("https://pf.test/api/system/backup/manifest", {
          headers: { "cf-connecting-ip": "203.0.113.7", ...(authorization ? { authorization } : {}) },
        }),
        env,
      );
    db.statements.length = 0;

    // Past the limit a wrong secret, or none, is 429 before anything is read.
    for (const authorization of ["Bearer wrong", undefined]) {
      const response = await backup(authorization);
      expect(response.status).toBe(429);
      expect(await error(response)).toBe("rate_limited");
    }
    expect(db.statements).toEqual([]);
    // Within it, the guess is told it is wrong, and counted.
    success = true;
    const wrong = await backup("Bearer wrong");
    expect(wrong.status).toBe(401);
    expect(await error(wrong)).toBe("unauthorized");
    expect(keys).toEqual(Array(3).fill("pf.test:system:203.0.113.7"));

    // The holder of the secret is not counted, so a long backup is never cut off by the limit.
    success = false;
    expect((await backup("Bearer backup-secret")).status).not.toBe(429);
    expect(keys).toHaveLength(3);
  });

  it("marks every answer as not to be sniffed", async () => {
    for (const path of ["/api/me", "/api/none", "/mcp"]) {
      const response = await send(path === "/mcp" ? "POST" : "GET", path);
      expect(response.headers.get("x-content-type-options")).toBe("nosniff");
    }
  });
});

it("serves the app with a policy that runs only its own scripts and cannot be framed", () => {
  const headers = readFileSync("apps/web/public/_headers", "utf8");
  const policy = /Content-Security-Policy: (.*)/.exec(headers)?.[1] ?? "";
  expect(policy).toContain("script-src 'self';");
  expect(policy).toContain("frame-ancestors 'none'");
  expect(readFileSync("apps/web/index.html", "utf8")).not.toMatch(/<script(?![^>]*\ssrc=)|\son\w+=/);
});

it("reads a bearer token in one way for every way in that takes one", () => {
  const secret = (authorization?: string) =>
    bearerSecret(new Request("https://pf.test/", { headers: authorization ? { authorization } : {} }));
  expect(secret("Bearer pft_a")).toBe("pft_a");
  expect(secret("bearer   pft_a  ")).toBe("pft_a");
  // Headers drop the trailing space: a scheme with no token is no Bearer header.
  expect(secret("Bearer ")).toBeNull();
  expect(secret("Basic pft_a")).toBeNull();
  expect(secret()).toBeNull();
});
