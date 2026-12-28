import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import worker from "../packages/cloudflare/src";
import type { Env } from "../packages/cloudflare/src/infrastructure/cloudflare/env";
import { createHttpClient, type HttpClientOptions } from "../packages/cli/src/adapters/http-client.ts";
import { CliError } from "../packages/cli/src/application/errors.ts";
import type { ApiClient, CliPorts } from "../packages/cli/src/application/ports.ts";
import { listProjects, listTaskComments, readTaskList } from "../packages/cli/src/application/server-data.ts";
import type { Command } from "../packages/cli/src/presentation/command.ts";
import { run } from "../packages/cli/src/presentation/run.ts";
import { createTestDatabase, type TestDatabase, testDialects } from "./support/databases";

// The CLI's HTTP client for /api/cli (docs/cli.md#transport): against a local mock server for every way a request
// can fail, and against the real Worker for the contract of docs/api-cli.md.

const token = "pft_test_secret_value_123";

interface Seen {
  method: string;
  url: string;
  headers: IncomingMessage["headers"];
  body: string;
}

type Handler = (request: Seen, response: ServerResponse) => void;

interface MockServer {
  origin: string;
  seen: Seen[];
  handle(handler: Handler): void;
  close(): Promise<void>;
}

async function mockServer(): Promise<MockServer> {
  const seen: Seen[] = [];
  let handler: Handler = (_request, response) => response.end();
  const server: Server = createServer((request, response) => {
    let body = "";
    request.on("data", (chunk: Buffer) => (body += chunk.toString()));
    request.on("end", () => {
      const entry = { method: request.method ?? "", url: request.url ?? "", headers: request.headers, body };
      seen.push(entry);
      handler(entry, response);
    });
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address() as AddressInfo;
  return {
    origin: `http://127.0.0.1:${port}`,
    seen,
    handle: (next) => void (handler = next),
    close: () =>
      new Promise((resolve) => {
        server.closeAllConnections();
        server.close(() => resolve());
      }),
  };
}

function reply(status: number, body: unknown, headers: Record<string, string> = {}): Handler {
  return (_request, response) => {
    const text = typeof body === "string" ? body : JSON.stringify(body);
    const type = typeof body === "string" ? "text/html; charset=utf-8" : "application/json; charset=utf-8";
    response.writeHead(status, { "content-type": type, ...headers });
    response.end(text);
  };
}

const noSleep = () => Promise.resolve();
const never = new AbortController().signal;

function clientFor(origin: string, options: Partial<HttpClientOptions> = {}): ApiClient {
  return createHttpClient({
    resolveConnection: async () => ({ origin, token }),
    sleep: noSleep,
    userAgent: "projectflare-cli/test",
    ...options,
  });
}

async function failure(promise: Promise<unknown>): Promise<CliError> {
  const error = await promise.then(
    () => null,
    (caught: unknown) => caught,
  );
  expect(error).toBeInstanceOf(CliError);
  return error as CliError;
}

describe("cli http client (mock server)", () => {
  let server: MockServer;
  beforeEach(async () => {
    server = await mockServer();
  });
  afterEach(() => server.close());

  it("sends the token, accept and JSON to <origin>/api/cli, and returns the JSON and its headers", async () => {
    server.handle(reply(200, [{ id: "prj_a" }], { "x-task-cursor": "c1" }));
    const api = clientFor(`${server.origin}/ignored/path`);
    const answer = await api.request({
      method: "GET",
      path: "/projects",
      query: { a: "1 2", b: undefined },
      signal: never,
    });
    expect(answer).toMatchObject({ status: 200, body: [{ id: "prj_a" }] });
    expect(answer.header("x-task-cursor")).toBe("c1");
    expect(server.seen[0]).toMatchObject({ method: "GET", url: "/api/cli/projects?a=1+2", body: "" });
    expect(server.seen[0]!.headers).toMatchObject({
      authorization: `Bearer ${token}`,
      accept: "application/json",
      "user-agent": "projectflare-cli/test",
    });
    expect(server.seen[0]!.headers["content-type"]).toBeUndefined();

    server.handle(reply(201, { id: "tsk_new" }));
    await api.request({ method: "POST", path: "/projects/prj_a/tasks", body: { title: "T" }, signal: never });
    expect(server.seen[1]).toMatchObject({ method: "POST", body: '{"title":"T"}' });
    expect(server.seen[1]!.headers["content-type"]).toBe("application/json");
  });

  it.each([
    [401, { error: "token_required" }, "unauthenticated", 4],
    [401, { error: "invalid_token" }, "unauthenticated", 4],
    [403, { error: "token_read_only" }, "permission_denied", 4],
    [403, { error: "forbidden" }, "permission_denied", 4],
    [403, "<html>Cloudflare Access login</html>", "permission_denied", 4],
    [404, { error: "not_found" }, "not_found", 6],
    [409, { error: "task_version_conflict", task: { id: "tsk_a", title: "secret title" } }, "conflict", 6],
    [400, { error: "invalid_json" }, "invalid_request", 6],
    [413, { error: "payload_too_large", maxBytes: 4194304 }, "invalid_request", 6],
    [422, { error: "invalid_title" }, "invalid_request", 6],
    [503, { error: "instance_read_only" }, "unavailable", 5],
    [503, { error: "instance_not_provisioned" }, "unavailable", 5],
    [500, { error: "internal_error", requestId: "req-1" }, "server_error", 5],
    [502, "<html>Bad gateway: secret page</html>", "server_error", 5],
  ] as const)("maps HTTP %i %j to %s (exit %i)", async (status, body, code, exit) => {
    server.handle(reply(status, body, { "x-request-id": "req-1" }));
    const error = await failure(clientFor(server.origin).request({ method: "GET", path: "/x", signal: never }));
    expect(error.code).toBe(code);
    expect(error.exitCode).toBe(exit);
    expect(error.details).toMatchObject({ status, requestId: "req-1" });
    const serverError = typeof body === "string" ? undefined : body.error;
    expect(error.details?.serverError).toBe(serverError);
    expect(error.message).toContain(serverError ?? `HTTP ${status}`);
    // Never the token, the body beyond its code, or a nested object of the details.
    const printed = `${error.message} ${JSON.stringify(error.details)}`;
    expect(printed).not.toContain(token);
    expect(printed).not.toMatch(/secret|Cloudflare Access login|<html>/);
    // GET is retried on 503, except the lasting ones above: one request each.
    expect(server.seen).toHaveLength(1);
  });

  it("keeps plain details of the server's error", async () => {
    server.handle(reply(413, { error: "payload_too_large", maxBytes: 4194304, nested: { a: 1 } }));
    const error = await failure(clientFor(server.origin).request({ method: "GET", path: "/x", signal: never }));
    expect(error.details?.server).toEqual({ maxBytes: 4194304 });
  });

  it("times out a request that gets no answer", async () => {
    server.handle(() => undefined);
    const api = clientFor(server.origin, { timeoutMs: 100, retries: 0 });
    const error = await failure(api.request({ method: "GET", path: "/slow", signal: never }));
    expect(error).toMatchObject({ code: "timeout", exitCode: 5 });
  });

  it("reports a refused connection as a network error, and retries it for GET only", async () => {
    await server.close();
    let calls = 0;
    const counting: HttpClientOptions["fetch"] = (input, init) => {
      calls++;
      return fetch(input, init);
    };
    const api = clientFor(server.origin, { fetch: counting });
    const error = await failure(api.request({ method: "GET", path: "/projects", signal: never }));
    expect(error).toMatchObject({ code: "network_error", exitCode: 5 });
    expect(error.message).toContain("ECONNREFUSED");
    expect(error.message).not.toContain("127.0.0.1");
    expect(calls).toBe(3);

    calls = 0;
    await failure(api.request({ method: "POST", path: "/tasks/t/comments", body: { body: "x" }, signal: never }));
    expect(calls).toBe(1);
    server = await mockServer();
  });

  it("refuses redirects, so the token never reaches the redirect's target", async () => {
    const target = await mockServer();
    try {
      for (const status of [301, 302, 307, 308]) {
        server.handle(reply(status, "", { location: `${target.origin}/api/cli/projects` }));
        for (const method of ["GET", "POST"] as const) {
          const error = await failure(
            clientFor(server.origin).request({ method, path: "/projects", body: {}, signal: never }),
          );
          expect(error).toMatchObject({ code: "redirect_refused", exitCode: 5, details: { status } });
        }
      }
      expect(target.seen).toEqual([]);
    } finally {
      await target.close();
    }
  });

  it("refuses a 2xx answer that is not JSON", async () => {
    server.handle(reply(200, "<html>Sign in</html>"));
    const api = clientFor(server.origin);
    expect(await failure(api.request({ method: "GET", path: "/me", signal: never }))).toMatchObject({
      code: "invalid_response",
      exitCode: 5,
    });
    server.handle((_request, response) => {
      response.writeHead(200, { "content-type": "application/json" });
      response.end("{not json");
    });
    expect((await failure(api.request({ method: "GET", path: "/me", signal: never }))).code).toBe("invalid_response");
  });

  it("retries a GET on 429 and 503, waiting Retry-After, but never a POST or PATCH", async () => {
    const waits: number[] = [];
    const sleep = async (ms: number) => void waits.push(ms);
    let answers = [reply(429, { error: "rate_limited" }, { "retry-after": "2" }), reply(503, { error: "busy" })];
    server.handle((request, response) => (answers.shift() ?? reply(200, { ok: true }))(request, response));
    const api = clientFor(server.origin, { sleep, retryDelayMs: 100 });
    expect((await api.request({ method: "GET", path: "/projects", signal: never })).body).toEqual({ ok: true });
    expect(server.seen).toHaveLength(3);
    expect(waits).toEqual([2000, 200]);

    for (const method of ["POST", "PATCH"] as const) {
      for (const status of [429, 503]) {
        server.seen.length = 0;
        answers = [reply(status, { error: "rate_limited" }, { "retry-after": "1" })];
        const error = await failure(api.request({ method, path: "/tasks/t", body: { title: "x" }, signal: never }));
        expect(error.exitCode).toBe(5);
        expect(server.seen).toHaveLength(1);
      }
    }
  });

  it("does not wait for a long Retry-After, and stops after the retries", async () => {
    server.handle(reply(429, { error: "rate_limited" }, { "retry-after": "60" }));
    const api = clientFor(server.origin);
    const error = await failure(api.request({ method: "GET", path: "/projects", signal: never }));
    expect(error).toMatchObject({ code: "rate_limited", details: { status: 429, retryAfterSeconds: 60 } });
    expect(error.message).toContain("60 s");
    expect(server.seen).toHaveLength(1);

    server.seen.length = 0;
    server.handle(reply(503, { error: "unavailable" }));
    await failure(api.request({ method: "GET", path: "/projects", signal: never }));
    expect(server.seen).toHaveLength(3);
  });

  it("stops at once when the command is cancelled, during a request or a wait", async () => {
    server.handle(() => undefined);
    const controller = new AbortController();
    const pending = clientFor(server.origin).request({ method: "GET", path: "/slow", signal: controller.signal });
    setTimeout(() => controller.abort(), 50);
    expect(await failure(pending)).toMatchObject({ code: "cancelled", exitCode: 130 });

    server.handle(reply(503, { error: "busy" }));
    const waiting = new AbortController();
    const api = createHttpClient({
      resolveConnection: async () => ({ origin: server.origin, token }),
      retryDelayMs: 60_000,
    });
    const request = api.request({ method: "GET", path: "/projects", signal: waiting.signal });
    setTimeout(() => waiting.abort(), 50);
    expect((await failure(request)).code).toBe("cancelled");
    expect(server.seen.length).toBeLessThanOrEqual(2);

    const aborted = AbortSignal.abort();
    expect((await failure(api.request({ method: "GET", path: "/projects", signal: aborted }))).code).toBe("cancelled");
  });

  it("refuses an origin or token it should not send, before any request (exit 3)", async () => {
    for (const [origin, secret] of [
      ["http://pm.example.com", token],
      ["https://user:pw@pm.example.com", token],
      ["not a url", token],
      [server.origin, "pft_with space"],
      [server.origin, ""],
    ]) {
      const api = createHttpClient({ resolveConnection: async () => ({ origin: origin!, token: secret! }) });
      const error = await failure(api.request({ method: "GET", path: "/me", signal: never }));
      expect(error).toMatchObject({ code: "invalid_config", exitCode: 3 });
      expect(error.message).not.toContain("pw");
    }
    expect(server.seen).toEqual([]);
  });

  it("is reported by `run` with the exit code, and details in the JSON envelope, without the token", async () => {
    server.handle(reply(401, { error: "invalid_token" }, { "x-request-id": "req-9" }));
    const api = clientFor(server.origin);
    const projects: Command = {
      name: "debug projects",
      summary: "Test only",
      run: async ({ signal }) => ({ data: await listProjects(api, signal), text: "" }),
    };
    const out: string[] = [];
    const err: string[] = [];
    const ports: CliPorts = {
      io: { stdout: (t) => out.push(t), stderr: (t) => err.push(t), stdinIsTTY: false, stdoutIsTTY: false },
      runtime: { cliVersion: "1.0.0", nodeVersion: "v26", platform: "linux", arch: "x64", env: {} },
      // The client here gets its connection directly; profiles and credentials are test/cli-profiles.test.ts's.
      input: { readStdin: async () => "", prompt: async () => "" },
      config: {
        userConfigPath: "/nonexistent/config.json",
        readUserConfig: async () => undefined,
        writeUserConfig: async () => {},
        readRepoConfig: async () => undefined,
        writeRepoConfig: async () => "/nonexistent/.projectflare.json",
      },
      secrets: { system: async () => undefined, of: () => ({}) as never },
    };
    const code = await run(["debug", "projects", "--json"], { ports, signal: never, commands: [projects] });
    expect(code).toBe(4);
    expect(err).toEqual([]);
    expect(JSON.parse(out.join(""))).toEqual({
      ok: false,
      error: {
        code: "unauthenticated",
        message: expect.stringContaining("invalid_token"),
        details: { status: 401, serverError: "invalid_token", requestId: "req-9" },
      },
    });
    expect(out.join("")).not.toContain(token);
  });

  it("checks the shape of what commands use", async () => {
    const api = clientFor(server.origin);
    server.handle(reply(200, [{ id: "prj_a", workspaceId: "ws", name: "A", extra: 1 }]));
    expect(await listProjects(api, never)).toEqual([{ id: "prj_a", workspaceId: "ws", name: "A", extra: 1 }]);
    for (const body of [{ projects: [] }, [{ id: "prj_a" }], [null]]) {
      server.handle(reply(200, body));
      expect((await failure(listProjects(api, never))).code).toBe("invalid_response");
    }
  });

  it("reads the task list whole, then its changes by cursor, and whole again on reset", async () => {
    const task = (id: string) => ({ id, projectId: "prj_a", title: id });
    server.handle((request, response) => {
      const url = new URL(request.url, "http://x");
      const since = url.searchParams.get("changedSince");
      if (since === "c1") return reply(200, { reset: false, cursor: "c2", tasks: [task("t2")] })(request, response);
      if (since === "old") return reply(200, { reset: true })(request, response);
      return reply(200, [task("t1"), task("t2")], { "x-task-cursor": "c1" })(request, response);
    });
    const api = clientFor(server.origin);
    const whole = await readTaskList(api, "prj/a", { signal: never });
    expect(whole).toMatchObject({ cursor: "c1", changesOnly: false, tasks: [{ id: "t1" }, { id: "t2" }] });
    expect(server.seen[0]!.url).toBe("/api/cli/projects/prj%2Fa/tasks");
    expect(await readTaskList(api, "prj_a", { since: "c1", signal: never })).toMatchObject({
      cursor: "c2",
      changesOnly: true,
      tasks: [{ id: "t2" }],
    });
    expect(await readTaskList(api, "prj_a", { since: "old", signal: never })).toMatchObject({
      cursor: "c1",
      changesOnly: false,
    });
    expect(server.seen.map((seen) => seen.url).slice(1)).toEqual([
      "/api/cli/projects/prj_a/tasks?changedSince=c1",
      "/api/cli/projects/prj_a/tasks?changedSince=old",
      "/api/cli/projects/prj_a/tasks",
    ]);
  });

  it("pages comments by before/beforeId, up to a bound", async () => {
    const all = Array.from({ length: 120 }, (_, index) => ({
      id: `c${String(120 - index).padStart(3, "0")}`,
      createdAt: `2026-01-01T00:00:${String(120 - index).padStart(3, "0")}`,
      body: "x",
    }));
    server.handle((request, response) => {
      const url = new URL(request.url, "http://x");
      const limit = Number(url.searchParams.get("limit"));
      const beforeId = url.searchParams.get("beforeId");
      const start = beforeId ? all.findIndex((comment) => comment.id === beforeId) + 1 : 0;
      reply(200, all.slice(start, start + limit))(request, response);
    });
    const api = clientFor(server.origin);
    const every = await listTaskComments(api, "tsk_a", { maxItems: 1000, signal: never });
    expect(every.comments.map((comment) => comment.id)).toEqual(all.map((comment) => comment.id));
    expect(every.truncated).toBe(false);
    expect(server.seen.map((seen) => seen.url)).toEqual([
      "/api/cli/tasks/tsk_a/comments?limit=50",
      "/api/cli/tasks/tsk_a/comments?limit=50&before=2026-01-01T00%3A00%3A071&beforeId=c071",
      "/api/cli/tasks/tsk_a/comments?limit=50&before=2026-01-01T00%3A00%3A021&beforeId=c021",
    ]);

    server.seen.length = 0;
    const some = await listTaskComments(api, "tsk_a", { maxItems: 60, signal: never });
    expect(some).toMatchObject({ truncated: true });
    expect(some.comments).toHaveLength(60);
    expect(server.seen).toHaveLength(2);

    // A server whose pages do not move is not paged forever.
    server.handle(reply(200, all.slice(0, 50)));
    expect((await failure(listTaskComments(api, "tsk_a", { signal: never }))).code).toBe("invalid_response");
  });
});

describe.each(testDialects)("cli http client against the Worker on %s", (dialect) => {
  let env: Env;
  let db: TestDatabase;
  const owner = { "CF-Access-Authenticated-User-Email": "owner@example.com" };

  const workerFetch: HttpClientOptions["fetch"] = (input, init) => worker.fetch(new Request(input, init), env);
  const client = (secret: string) =>
    createHttpClient({
      resolveConnection: async () => ({ origin: "http://localhost", token: secret }),
      fetch: workerFetch,
    });

  async function createToken(input: Record<string, unknown>) {
    const response = await worker.fetch(
      new Request("http://pf.test/api/workspaces/ws_demo/api-tokens", {
        method: "POST",
        headers: { ...owner, "content-type": "application/json" },
        body: JSON.stringify({ name: "cli", ...input }),
      }),
      env,
    );
    if (response.status !== 201) throw new Error(`token not created: ${await response.text()}`);
    return ((await response.json()) as { token: string }).token;
  }

  beforeEach(async () => {
    db = await createTestDatabase(dialect);
    env = db.env;
    const me = await worker.fetch(new Request("http://pf.test/api/me", { headers: owner }), env);
    if (me.status !== 200) throw new Error("sign-in failed");
    const comments = Array.from(
      { length: 55 },
      (_, index) =>
        `('cmt_${String(index).padStart(2, "0")}', 'tsk_a', 'Comment ${index}', '2026-01-01T00:00:${String(index).padStart(2, "0")}.000Z')`,
    ).join(", ");
    await db.exec(`
    INSERT INTO projects (id, workspace_id, name, slug) VALUES ('prj_a', 'ws_demo', 'A', 'a'), ('prj_b', 'ws_demo', 'B', 'b');
    INSERT INTO task_statuses (id, project_id, name, color, position, is_done, is_archived)
      VALUES ('todo', 'prj_a', 'Todo', '#64748b', 1, 0, 0);
    INSERT INTO tasks (id, project_id, title, status) VALUES ('tsk_a', 'prj_a', 'Write the spec', 'todo');
    INSERT INTO task_comments (id, task_id, body, created_at) VALUES ${comments};
  `);
  });

  it("lists the token's projects, and pages the task list and comments", async () => {
    const api = client(await createToken({ accessLevel: "read", projectIds: ["prj_a"] }));
    expect((await listProjects(api, never)).map((project) => project.id)).toEqual(["prj_a"]);

    const list = await readTaskList(api, "prj_a", { signal: never });
    expect(list.tasks.map((task) => task.id)).toEqual(["tsk_a"]);
    expect(list.cursor).toBeTruthy();
    expect(await readTaskList(api, "prj_a", { since: list.cursor, signal: never })).toMatchObject({
      changesOnly: true,
      tasks: [],
    });

    const { comments, truncated } = await listTaskComments(api, "tsk_a", { signal: never });
    expect(truncated).toBe(false);
    expect(comments).toHaveLength(55);
    expect(comments[0]!.id).toBe("cmt_54");
    expect(comments.at(-1)!.id).toBe("cmt_00");
  });

  it("maps the server's refusals to the CLI's errors", async () => {
    const reader = client(await createToken({ accessLevel: "read", projectIds: ["prj_a"] }));
    expect(
      await failure(
        reader.request({ method: "POST", path: "/projects/prj_a/tasks", body: { title: "No" }, signal: never }),
      ),
    ).toMatchObject({
      code: "permission_denied",
      exitCode: 4,
      details: { status: 403, serverError: "token_read_only" },
    });
    expect(await failure(reader.request({ method: "GET", path: "/projects/prj_b", signal: never }))).toMatchObject({
      code: "not_found",
      exitCode: 6,
    });
    expect(
      await failure(reader.request({ method: "GET", path: "/workspaces/ws_demo/members", signal: never })),
    ).toMatchObject({ code: "not_found" });

    const unknown = await failure(listProjects(client("pft_nope"), never));
    expect(unknown).toMatchObject({ code: "unauthenticated", exitCode: 4, details: { serverError: "invalid_token" } });
    expect(unknown.details?.requestId).toBeTruthy();

    const writer = client(await createToken({ accessLevel: "write" }));
    const created = await writer.request({
      method: "POST",
      path: "/projects/prj_a/tasks",
      body: { title: "From the CLI" },
      signal: never,
    });
    expect(created).toMatchObject({ status: 201, body: { title: "From the CLI", projectId: "prj_a" } });
  });
});
