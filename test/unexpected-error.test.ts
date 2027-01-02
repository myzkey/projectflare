import { afterEach, describe, expect, it, vi } from "vitest";
import worker from "../packages/cloudflare/src";
import type { Env } from "../packages/cloudflare/src/infrastructure/cloudflare/env";
import { createTestDatabase } from "./support/databases";

// An error nobody expected (here: the database throws) is answered with an id to find it by and nothing else: what
// it says can describe the database, so it goes to the log only.

const detail = "no such column: users.password_hash in SELECT secret_detail";

/** An env whose database throws on every statement, as one that is down or out of step with the code. */
async function brokenEnv(): Promise<Env> {
  const { env } = await createTestDatabase("d1");
  const failing = () => {
    throw new TypeError(detail);
  };
  return { ...env, DB: { prepare: failing, batch: failing, exec: failing } as unknown as D1Database };
}

describe("an unexpected error", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it.each([
    ["a signed-in request", "GET", "/api/me?query=private", { "CF-Access-Authenticated-User-Email": "o@example.com" }],
    ["a command-line request", "GET", "/api/cli/me?query=private", { authorization: "Bearer pft_private" }],
    [
      "an MCP request",
      "POST",
      "/mcp?query=private",
      { authorization: "Bearer pft_private", "content-type": "application/json" },
    ],
  ])("of %s answers only internal_error and the request's id", async (_what, method, path, headers) => {
    const logged = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const response = await worker.fetch(
      new Request(`http://pf.test${path}`, { method, headers, body: method === "POST" ? "{}" : undefined }),
      await brokenEnv(),
    );
    expect(response.status).toBe(500);
    const text = await response.text();
    const requestId = response.headers.get("x-request-id");
    expect(requestId).toMatch(/^[0-9a-f-]{36}$/);
    // Exactly these two keys: no message, no stack, no name of the error.
    expect(JSON.parse(text)).toStrictEqual({ error: "internal_error", requestId });
    expect(text).not.toContain("secret_detail");

    // The log's JSON line finds the failure without the query, the token or the error's text.
    const line = logged.mock.calls.map(([first]) => String(first)).find((first) => first.startsWith("{")) as string;
    expect(JSON.parse(line)).toStrictEqual({
      event: "request_failed",
      requestId,
      method,
      route: path.startsWith("/mcp") ? "/mcp" : "GET /api/me",
      status: 500,
      error: "TypeError",
    });
    // The error itself is logged next to it, for whoever reads the log.
    expect(logged.mock.calls.some((call) => call.includes(`request ${requestId} failed`))).toBe(true);
  });

  it("names the request by Cloudflare's ray id when there is one", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const response = await worker.fetch(
      new Request("http://pf.test/api/me", {
        headers: { "CF-Access-Authenticated-User-Email": "o@example.com", "cf-ray": "8f2a1b3c4d5e6f70-NRT" },
      }),
      await brokenEnv(),
    );
    expect(response.headers.get("x-request-id")).toBe("8f2a1b3c4d5e6f70-NRT");
    expect(await response.json()).toStrictEqual({ error: "internal_error", requestId: "8f2a1b3c4d5e6f70-NRT" });
  });
});
