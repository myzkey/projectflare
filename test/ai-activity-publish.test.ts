/**
 * Reporting and reading AI Activity (#95, docs/ai-activity.md): the MCP tool `projectflare.ai_activity.publish`,
 * which only recording tokens call, and the REST lists of a project's sessions and a session's activities.
 */
import { beforeEach, describe, expect, it } from "vitest";
import worker from "../packages/cloudflare/src";
import type { Env } from "../packages/cloudflare/src/infrastructure/cloudflare/env";
import { createTestDatabase, type TestDatabase, testDialects } from "./support/databases";

describe.each(testDialects)("AI Activity reports and lists on %s", (dialect) => {
  let env: Env;
  let db: TestDatabase;
  let token: string;

  const as = (email: string) => ({ "CF-Access-Authenticated-User-Email": email });
  const owner = as("owner@example.com");
  const editor = as("editor@example.com");

  async function send(path: string, init: { method?: string; headers?: Record<string, string>; body?: unknown }) {
    const response = await worker.fetch(
      new Request(`http://pf.test${path}`, {
        method: init.method ?? "GET",
        headers: { ...init.headers, ...(init.body ? { "content-type": "application/json" } : {}) },
        body: init.body ? JSON.stringify(init.body) : undefined,
      }),
      env,
    );
    const text = await response.text();
    return { status: response.status, body: text ? (JSON.parse(text) as any) : null };
  }
  const api = (method: string, path: string, body?: unknown, headers = owner) => send(path, { method, headers, body });
  const get = (path: string, headers = owner) => api("GET", path, undefined, headers);

  async function createToken(input: Record<string, unknown>, headers = editor) {
    const created = await api("POST", "/api/workspaces/ws_demo/api-tokens", { name: "agent", ...input }, headers);
    if (created.status !== 201) throw new Error(`token not created: ${JSON.stringify(created.body)}`);
    return created.body.token as string;
  }

  const now = Date.now();
  const at = (minutes: number) => new Date(Math.floor(now / 1000) * 1000 + minutes * 60_000).toISOString();
  const session = (over: Record<string, unknown> = {}) => ({
    clientSessionId: "cs-1",
    tool: "claude_code",
    state: "active",
    sequence: 1,
    startedAt: at(-60),
    ...over,
  });
  const activity = (over: Record<string, unknown> = {}) => ({
    clientActivityId: "act-1",
    startedAt: at(-30),
    endedAt: at(-10),
    title: "Paging for the session list",
    summary: "Added keyset paging and its tests.",
    kind: "implementation",
    ...over,
  });
  /** Calls the tool and gives its result: the stored outcome, or `{ error }` with the refusal's code. */
  async function publish(args: Record<string, unknown>, using = token) {
    const response = await send("/mcp", {
      method: "POST",
      headers: { authorization: `Bearer ${using}` },
      body: {
        jsonrpc: "2.0",
        id: 1,
        method: "tools/call",
        params: { name: "projectflare.ai_activity.publish", arguments: args },
      },
    });
    const result = response.body.result;
    return result.isError ? { error: result.structuredContent.error } : result.structuredContent;
  }
  const report = (over: Record<string, unknown> = {}) =>
    publish({ schemaVersion: 1, projectId: "prj_a", session: session(), ...over });

  beforeEach(async () => {
    db = await createTestDatabase(dialect);
    env = db.env;
    if ((await get("/api/me")).status !== 200) throw new Error("sign-in failed");
    await db.exec(`
      INSERT INTO projects (id, workspace_id, name, slug) VALUES ('prj_a', 'ws_demo', 'A', 'a'), ('prj_b', 'ws_demo', 'B', 'b');
      INSERT INTO users (id, email, name) VALUES
        ('usr_ed', 'editor@example.com', 'Editor'), ('usr_vw', 'viewer@example.com', 'Viewer'),
        ('usr_out', 'outsider@example.com', 'Outsider');
      INSERT INTO workspace_members (workspace_id, user_id, role) VALUES
        ('ws_demo', 'usr_ed', 'member'), ('ws_demo', 'usr_vw', 'member'), ('ws_demo', 'usr_out', 'member');
      INSERT INTO project_members (project_id, user_id, role) VALUES
        ('prj_a', 'usr_ed', 'editor'), ('prj_b', 'usr_ed', 'editor'), ('prj_a', 'usr_vw', 'viewer');
    `);
    const shared = await api("PUT", "/api/projects/prj_a/ai-activity/settings", { enabled: true });
    if (shared.status !== 200) throw new Error(`sharing not turned on: ${JSON.stringify(shared.body)}`);
    token = await createToken({ purpose: "ai_activity", projectIds: ["prj_a", "prj_b"] });
  });

  it("records a state alone, then an activity once, and writes no audit entry for either", async () => {
    const auditBefore = (await db.all("SELECT id FROM audit_logs")).length;
    expect(await report()).toMatchObject({ state: "active", sequence: 1, applied: true, activity: null });
    expect(await db.all("SELECT id FROM ai_activities")).toEqual([]);
    const sent = { session: session({ state: "idle", sequence: 2 }), activity: activity() };
    expect(await report(sent)).toMatchObject({ state: "idle", sequence: 2, applied: true, activity: "stored" });
    // A retry keeps its ids: nothing more is stored.
    expect(await report(sent)).toMatchObject({ applied: false, activity: "duplicate" });
    expect(await report({ session: session({ sequence: 3 }), activity: activity({ summary: "Other" }) })).toEqual({
      error: expect.objectContaining({ code: "ai_activity_conflict", status: 409 }),
    });
    // An older state changes nothing.
    expect(await report({ session: session({ state: "ended", sequence: 1 }) })).toMatchObject({
      state: "idle",
      applied: false,
    });
    expect(
      await db.all(
        "SELECT client_activity_id, actor_user_id FROM ai_activities JOIN ai_sessions s ON s.id = session_id",
      ),
    ).toEqual([{ client_activity_id: "act-1", actor_user_id: "usr_ed" }]);
    expect((await db.all("SELECT id FROM audit_logs")).length).toBe(auditBefore);
  });

  it("refuses input outside the contract, unknown fields at any level included", async () => {
    const code = async (args: Record<string, unknown>) => {
      const result = await publish({ schemaVersion: 1, projectId: "prj_a", session: session(), ...args });
      return result.error
        ? `${result.error.code}${result.error.details?.field ? `:${result.error.details.field}` : ""}`
        : "ok";
    };
    expect(await code({})).toBe("ok");
    expect(await code({ schemaVersion: 2 })).toBe("invalid_argument:schemaVersion");
    expect(await code({ actorUserId: "usr_owner" })).toBe("unknown_argument:actorUserId");
    expect(await code({ session: { ...session(), prompt: "secret" } })).toBe("unknown_field:session.prompt");
    expect(await code({ activity: { ...activity(), diff: "+x" } })).toBe("unknown_field:activity.diff");
    expect(await code({ session: session({ state: "busy" }) })).toBe("invalid_ai_state:state");
    expect(await code({ session: session({ tool: "Claude Code" }) })).toBe("invalid_ai_tool:tool");
    expect(await code({ session: session({ sequence: 0 }) })).toBe("invalid_ai_sequence:sequence");
    expect(await code({ session: session({ startedAt: at(60) }) })).toBe("ai_time_in_future:startedAt");
    expect(await code({ session: session({ startedAt: "yesterday" }) })).toBe("invalid_ai_time:startedAt");
    expect(await code({ activity: activity({ endedAt: at(-40) }) })).toBe(
      "invalid_ai_activity_period:activity.endedAt",
    );
    expect(await code({ activity: activity({ kind: "chat" }) })).toBe("invalid_ai_activity_kind:activity.kind");
    expect(await code({ activity: activity({ summary: " " }) })).toBe("value_required:activity.summary");
    expect(await code({ activity: activity({ summary: "x".repeat(2001) }) })).toBe("value_too_long:activity.summary");
    const tooLarge = await publish({
      schemaVersion: 1,
      projectId: "prj_a",
      session: session({ title: "x".repeat(20_000) }),
    });
    expect(tooLarge.error).toMatchObject({ code: "ai_activity_report_too_large", status: 413 });
    expect(await db.all("SELECT id FROM ai_sessions")).toEqual([{ id: expect.any(String) }]);
  });

  it("enforces the recording token, the project's sharing and the token's projects on the server", async () => {
    const general = await createToken({ accessLevel: "write", projectIds: ["prj_a"] });
    const listed = await send("/mcp", {
      method: "POST",
      headers: { authorization: `Bearer ${general}` },
      body: { jsonrpc: "2.0", id: 1, method: "tools/list", params: {} },
    });
    expect(listed.body.result.tools.map((tool: { name: string }) => tool.name)).not.toContain(
      "projectflare.ai_activity.publish",
    );
    expect((await publish({ schemaVersion: 1, projectId: "prj_a", session: session() }, general)).error.code).toBe(
      "ai_activity_token_required",
    );
    expect((await publish({ schemaVersion: 1, projectId: "prj_b", session: session() })).error.code).toBe(
      "ai_activity_not_shared",
    );
    expect((await publish({ schemaVersion: 1, projectId: "prj_gone", session: session() })).error.code).toBe(
      "project_not_found",
    );
    const onlyB = await createToken({ purpose: "ai_activity", projectIds: ["prj_b"] });
    expect((await publish({ schemaVersion: 1, projectId: "prj_a", session: session() }, onlyB)).error.code).toBe(
      "project_not_found",
    );
    expect(await db.all("SELECT id FROM ai_sessions")).toEqual([]);
  });

  it("refuses a new activity past a session's room, and still answers one sent again", async () => {
    await report({ activity: activity() });
    await db.exec(`
      WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < 999)
      INSERT INTO ai_activities (id, session_id, client_activity_id, started_at, ended_at, title, summary, kind, created_at)
      SELECT 'fill_' || i, s.id, 'fill-' || i, '2026-01-01 00:00:00', '2026-01-01 00:00:00', 't', 's', 'other', '2026-01-01 00:00:00'
      FROM n, ai_sessions s;
    `);
    const sequence = { session: session({ sequence: 2 }) };
    expect((await report({ ...sequence, activity: activity({ clientActivityId: "act-new" }) })).error).toMatchObject({
      code: "ai_activity_limit_reached",
      status: 409,
      details: { max: 1000 },
    });
    expect(await report({ ...sequence, activity: activity() })).toMatchObject({ applied: true, activity: "duplicate" });
    expect(await report({ session: session({ sequence: 3 }) })).toMatchObject({ applied: true });
  });

  it("limits a project's reports together, after each caller's own limit", async () => {
    const keys: string[] = [];
    env.RATE_LIMITER = {
      limit: async ({ key }: { key: string }) => {
        keys.push(key);
        return { success: !key.includes(":ai_activity:") };
      },
    } as never;
    expect((await report()).error).toMatchObject({ code: "rate_limited", status: 429 });
    expect(keys.at(-1)).toBe("pf.test:ai_activity:prj_a");
    expect(await db.all("SELECT id FROM ai_sessions")).toEqual([]);
  });

  it("lists a project's sessions by start, filtered, in stable pages, to its members only", async () => {
    await report({ session: session({ clientSessionId: "s1", startedAt: at(-50) }) });
    await report({ session: session({ clientSessionId: "s2", startedAt: at(-40), state: "idle", tool: "codex" }) });
    await report({ session: session({ clientSessionId: "s3", startedAt: at(-30), title: "Fix the list" }) });
    await db.exec("UPDATE ai_sessions SET actor_user_id = 'usr_vw' WHERE client_session_id = 's3'");

    const first = await get("/api/projects/prj_a/ai-activity/sessions?limit=2", as("viewer@example.com"));
    expect(first.status).toBe(200);
    expect(first.body).toMatchObject({ hasMore: true, nextCursor: expect.any(String) });
    expect(first.body.items.map((item: { startedAt: string }) => item.startedAt)).toEqual([at(-30), at(-40)]);
    expect(first.body.items[0]).toEqual({
      id: expect.any(String),
      projectId: "prj_a",
      actorUserId: "usr_vw",
      tool: "claude_code",
      title: "Fix the list",
      state: "active",
      startedAt: at(-30),
      lastSeenAt: expect.any(String),
      endedAt: null,
    });
    // A newer report from a listed session moves nothing between pages.
    await report({ session: session({ clientSessionId: "s1", startedAt: at(-50), sequence: 2, state: "ended" }) });
    const rest = await get(`/api/projects/prj_a/ai-activity/sessions?limit=2&cursor=${first.body.nextCursor}`);
    expect(rest.body).toMatchObject({ hasMore: false, nextCursor: null });
    expect(rest.body.items.map((item: { state: string; startedAt: string }) => [item.startedAt, item.state])).toEqual([
      [at(-50), "ended"],
    ]);

    const filtered = async (query: string) =>
      (await get(`/api/projects/prj_a/ai-activity/sessions?${query}`)).body.items.map(
        (item: { startedAt: string }) => item.startedAt,
      );
    expect(await filtered("userId=usr_ed")).toEqual([at(-40), at(-50)]);
    expect(await filtered("state=idle")).toEqual([at(-40)]);
    expect(await filtered("tool=codex")).toEqual([at(-40)]);
    expect(await filtered(`from=${encodeURIComponent(at(-45))}&to=${encodeURIComponent(at(-30))}`)).toEqual([at(-40)]);
    expect(await get("/api/projects/prj_a/ai-activity/sessions?state=busy")).toMatchObject({
      status: 400,
      body: { error: "invalid_ai_state" },
    });
    expect((await get("/api/projects/prj_a/ai-activity/sessions?cursor=bad")).status).toBe(400);
    // Not a member: as if the project did not exist. Another project lists none of these.
    expect((await get("/api/projects/prj_a/ai-activity/sessions", as("outsider@example.com"))).status).toBe(404);
    expect((await get("/api/projects/prj_b/ai-activity/sessions")).body.items).toEqual([]);
    // A recording token reads nothing: no CLI route lists sessions, and core refuses it the operation.
    expect(
      (await send("/api/cli/projects/prj_a/ai-activity/sessions", { headers: { authorization: `Bearer ${token}` } }))
        .status,
    ).toBe(404);
  });

  it("lists a session's activities by end in pages, and only under the session's own project", async () => {
    await report({ activity: activity({ clientActivityId: "a1", endedAt: at(-20) }) });
    for (const [index, id] of ["a2", "a3"].entries()) {
      await report({
        session: session({ sequence: 2 + index }),
        activity: activity({ clientActivityId: id, endedAt: at(-15 + index) }),
      });
    }
    const [{ id: sessionId }] = await db.all<{ id: string }>("SELECT id FROM ai_sessions");
    const path = `/api/projects/prj_a/ai-activity/sessions/${sessionId}/activities`;
    const first = await get(`${path}?limit=2`, as("viewer@example.com"));
    expect(first.status).toBe(200);
    expect(first.body.session).toMatchObject({ id: sessionId, actorUserId: "usr_ed" });
    expect(first.body.items.map((item: { endedAt: string }) => item.endedAt)).toEqual([at(-14), at(-15)]);
    expect(first.body.items[0]).toEqual({
      id: expect.any(String),
      sessionId,
      kind: "implementation",
      title: "Paging for the session list",
      summary: "Added keyset paging and its tests.",
      outcome: null,
      startedAt: at(-30),
      endedAt: at(-14),
      // Linked by hand only (#99): none yet.
      tasks: [],
    });
    const rest = await get(`${path}?limit=2&cursor=${first.body.nextCursor}`);
    expect(rest.body).toMatchObject({ hasMore: false, items: [{ endedAt: at(-20) }] });
    await db.exec("INSERT INTO project_members (project_id, user_id, role) VALUES ('prj_b', 'usr_vw', 'viewer')");
    expect(
      await get(`/api/projects/prj_b/ai-activity/sessions/${sessionId}/activities`, as("viewer@example.com")),
    ).toMatchObject({ status: 404, body: { error: "ai_session_not_found" } });
    expect((await get(`/api/projects/prj_a/ai-activity/sessions/ais_none/activities`)).status).toBe(404);
  });

  it("keeps what was shared readable once sharing is off, and takes no more", async () => {
    await report({ activity: activity() });
    await api("PUT", "/api/projects/prj_a/ai-activity/settings", { enabled: false });
    expect((await report({ session: session({ sequence: 2 }) })).error.code).toBe("ai_activity_not_shared");
    expect((await get("/api/projects/prj_a/ai-activity/sessions")).body.items).toHaveLength(1);
  });
});
