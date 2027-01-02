/**
 * AI Activity's deletion, retention and export (#98, docs/ai-activity.md "Retention and deletion"): one's own
 * sessions or, for a project's admins, anyone's; the cron's removal of what is past keeping; retries that cannot
 * bring anything back; and the export of what was shared. Across #93–#97: long and many sessions, stopping, retries
 * and who may do what, on D1 and PostgreSQL.
 */
import { beforeEach, describe, expect, it } from "vitest";
import worker from "../packages/cloudflare/src";
import { aiActivityRetention } from "../packages/core/src/domain/ai-activity";
import type { Env } from "../packages/cloudflare/src/infrastructure/cloudflare/env";
import { runScheduledWork } from "../packages/cloudflare/src/presentation/http/scheduled-work";
import { createTestDatabase, type TestDatabase, testDialects } from "./support/databases";

describe.each(testDialects)("AI Activity deletion, retention and export on %s", (dialect) => {
  let env: Env;
  let db: TestDatabase;
  let editorToken: string;
  let viewerToken: string;

  const as = (email: string) => ({ "CF-Access-Authenticated-User-Email": email });
  const owner = as("owner@example.com");
  const editor = as("editor@example.com");
  const other = as("other@example.com");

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
  const api = (method: string, path: string, body?: unknown, headers: Record<string, string> = owner) =>
    send(path, { method, headers, body });
  const get = (path: string, headers: Record<string, string> = owner) => api("GET", path, undefined, headers);

  async function createToken(headers: Record<string, string>) {
    const created = await api(
      "POST",
      "/api/workspaces/ws_demo/api-tokens",
      { name: "hooks", purpose: "ai_activity", projectIds: ["prj_a", "prj_b"] },
      headers,
    );
    if (created.status !== 201) throw new Error(`token not created: ${JSON.stringify(created.body)}`);
    return created.body.token as string;
  }

  const now = Date.now();
  const at = (minutes: number) => new Date(Math.floor(now / 1000) * 1000 + minutes * 60_000).toISOString();
  const day = 24 * 60;
  async function publish(args: Record<string, unknown>, token: string) {
    const response = await send("/mcp", {
      method: "POST",
      headers: { authorization: `Bearer ${token}` },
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
  /** A report for session `id`: its state at `sequence`, with an activity `act` when given. */
  const report = (
    token: string,
    id: string,
    sequence: number,
    options: {
      project?: string;
      act?: string;
      startedAt?: string;
      actStartedAt?: string;
      endedAt?: string;
      state?: string;
    } = {},
  ) =>
    publish(
      {
        schemaVersion: 1,
        projectId: options.project ?? "prj_a",
        session: {
          clientSessionId: id,
          tool: "claude_code",
          state: options.state ?? "active",
          sequence,
          startedAt: options.startedAt ?? at(-120),
        },
        ...(options.act
          ? {
              activity: {
                clientActivityId: options.act,
                startedAt: options.actStartedAt ?? at(-30),
                endedAt: options.endedAt ?? at(-10),
                title: "Work",
                summary: `Summary of ${options.act}`,
                kind: "implementation",
              },
            }
          : {}),
      },
      token,
    );
  const sessionId = async (clientSessionId: string) =>
    (await db.all<{ id: string }>(`SELECT id FROM ai_sessions WHERE client_session_id = '${clientSessionId}'`))[0]?.id;
  const count = async (table: string) =>
    Number((await db.all<{ n: number }>(`SELECT COUNT(*) AS n FROM ${table}`))[0]?.n);

  beforeEach(async () => {
    db = await createTestDatabase(dialect);
    // The cron's daily check for a release (scheduled-work.ts) is not this file's subject: GitHub is never asked.
    env = { ...db.env, UPDATE_CHECK: "off" };
    if ((await get("/api/me")).status !== 200) throw new Error("sign-in failed");
    await db.exec(`
      INSERT INTO projects (id, workspace_id, name, slug) VALUES ('prj_a', 'ws_demo', 'A', 'a'), ('prj_b', 'ws_demo', 'B', 'b');
      INSERT INTO users (id, email, name) VALUES ('usr_ed', 'editor@example.com', 'Editor'), ('usr_ot', 'other@example.com', 'Other');
      INSERT INTO workspace_members (workspace_id, user_id, role) VALUES ('ws_demo', 'usr_ed', 'member'), ('ws_demo', 'usr_ot', 'member');
      INSERT INTO project_members (project_id, user_id, role) VALUES
        ('prj_a', 'usr_ed', 'editor'), ('prj_b', 'usr_ed', 'editor'), ('prj_a', 'usr_ot', 'editor'), ('prj_b', 'usr_ot', 'editor');
    `);
    for (const project of ["prj_a", "prj_b"]) {
      const shared = await api("PUT", `/api/projects/${project}/ai-activity/settings`, { enabled: true });
      if (shared.status !== 200) throw new Error(`sharing not turned on: ${JSON.stringify(shared.body)}`);
    }
    editorToken = await createToken(editor);
    viewerToken = await createToken(other);
  });

  it("deletes one's own session, refuses another's to a non-admin, and lets an admin delete any", async () => {
    await report(editorToken, "mine", 1, { act: "a1" });
    await report(viewerToken, "theirs", 1, { act: "b1" });
    await report(editorToken, "elsewhere", 1, { project: "prj_b", act: "c1" });
    const mine = await sessionId("mine");
    const theirs = await sessionId("theirs");
    const elsewhere = await sessionId("elsewhere");

    expect(await api("DELETE", `/api/projects/prj_a/ai-activity/sessions/${theirs}`, undefined, editor)).toMatchObject({
      status: 403,
      body: { error: "ai_session_not_yours" },
    });
    // Another project's session is not found through this one.
    expect(
      await api("DELETE", `/api/projects/prj_a/ai-activity/sessions/${elsewhere}`, undefined, editor),
    ).toMatchObject({ status: 404, body: { error: "ai_session_not_found" } });
    expect(await api("DELETE", `/api/projects/prj_a/ai-activity/sessions/${mine}`, undefined, editor)).toEqual({
      status: 200,
      body: { deleted: 1 },
    });
    // The owner administers the project: anyone's session.
    expect(await api("DELETE", `/api/projects/prj_a/ai-activity/sessions/${theirs}`)).toEqual({
      status: 200,
      body: { deleted: 1 },
    });
    expect(await db.all("SELECT client_session_id FROM ai_sessions")).toEqual([{ client_session_id: "elsewhere" }]);
    expect(await db.all("SELECT client_activity_id FROM ai_activities")).toEqual([{ client_activity_id: "c1" }]);
    // Recorded by session, with nothing the session said.
    const audit = await db.all<{ action: string; target_id: string; metadata_json: string | null; outcome: string }>(
      "SELECT action, target_id, metadata_json, outcome FROM audit_logs WHERE action = 'ai_activity.session.delete'",
    );
    expect(audit.map((row) => `${row.outcome}:${row.target_id}`).sort()).toEqual(
      [`failure:${elsewhere}`, `failure:${theirs}`, `success:${mine}`, `success:${theirs}`].sort(),
    );
    expect(JSON.stringify(audit)).not.toContain("Summary of");
  });

  it("deletes all of one's own sessions in a project, and everyone's only for its admins", async () => {
    await report(editorToken, "e1", 1, { act: "a" });
    await report(editorToken, "e2", 1);
    await report(viewerToken, "o1", 1, { act: "b" });
    await report(editorToken, "b1", 1, { project: "prj_b" });

    expect(await api("DELETE", "/api/projects/prj_a/ai-activity/mine", undefined, editor)).toEqual({
      status: 200,
      body: { deleted: 2 },
    });
    expect((await db.all("SELECT client_session_id FROM ai_sessions ORDER BY client_session_id")).length).toBe(2);
    expect(await api("DELETE", "/api/projects/prj_a/ai-activity/sessions", undefined, other)).toMatchObject({
      status: 403,
    });
    expect(await api("DELETE", "/api/projects/prj_a/ai-activity/sessions")).toEqual({
      status: 200,
      body: { deleted: 1 },
    });
    // The other project keeps its own.
    expect(await db.all("SELECT client_session_id FROM ai_sessions")).toEqual([{ client_session_id: "b1" }]);
    expect(await count("ai_activities")).toBe(0);
    expect(
      (await db.all<{ action: string }>("SELECT action FROM audit_logs WHERE action LIKE 'ai_activity.sessions.%'"))
        .map((row) => row.action)
        .sort(),
    ).toEqual([
      "ai_activity.sessions.delete_all",
      "ai_activity.sessions.delete_all",
      "ai_activity.sessions.delete_own",
    ]);
  });

  it("refuses a retry for a deleted session, and anything older than AI Activity is kept", async () => {
    await report(editorToken, "gone", 1, { act: "a1" });
    await api("DELETE", `/api/projects/prj_a/ai-activity/sessions/${await sessionId("gone")}`, undefined, editor);
    // The client's queue sends what it had again, and a newer heartbeat: neither brings the session back.
    expect(await report(editorToken, "gone", 1, { act: "a1" })).toEqual({
      error: expect.objectContaining({ code: "ai_session_deleted", status: 410 }),
    });
    expect(await report(editorToken, "gone", 2)).toEqual({
      error: expect.objectContaining({ code: "ai_session_deleted", status: 410 }),
    });
    expect(await count("ai_sessions")).toBe(0);
    // Another person's session with the same client id is theirs.
    expect(await report(viewerToken, "gone", 1)).toMatchObject({ applied: true });

    const old = at(-(aiActivityRetention.days * day + 60));
    expect(await report(editorToken, "ancient", 1, { startedAt: old })).toEqual({
      error: expect.objectContaining({ code: "ai_activity_report_expired", status: 410 }),
    });
    const older = at(-(aiActivityRetention.days * day + 90));
    expect(await report(editorToken, "late", 1, { act: "x", actStartedAt: older, endedAt: old })).toEqual({
      error: expect.objectContaining({ code: "ai_activity_report_expired", status: 410 }),
    });
    expect(await count("ai_activities")).toBe(0);
  });

  it("refuses reports while sharing is off, keeps what was shared, and deletes it only on request", async () => {
    await report(editorToken, "kept", 1, { act: "a1" });
    await api("PUT", "/api/projects/prj_a/ai-activity/settings", { enabled: false });
    expect(await report(editorToken, "kept", 2, { act: "a2" })).toEqual({
      error: expect.objectContaining({ code: "ai_activity_not_shared", status: 403 }),
    });
    expect((await get("/api/projects/prj_a/ai-activity/sessions", editor)).body.items).toHaveLength(1);
    expect(await count("ai_activities")).toBe(1);
    expect(await api("DELETE", "/api/projects/prj_a/ai-activity/mine", undefined, editor)).toMatchObject({
      body: { deleted: 1 },
    });
    expect(await count("ai_activities")).toBe(0);
  });

  it("removes sessions past keeping on the cron, a batch at a time, and their kept keys", async () => {
    const stamp = (minutes: number) => at(minutes).replace("T", " ").slice(0, 19);
    const old = stamp(-(aiActivityRetention.days * day + 60));
    const recent = stamp(-(aiActivityRetention.days * day - 60));
    const rows = Array.from({ length: aiActivityRetention.purgeBatch + 5 }, (_, index) => {
      const id = `old_${String(index).padStart(4, "0")}`;
      return `('${id}', 'prj_a', 'usr_ed', '${id}', 'claude_code', '${old}', '${old}', 'ended', 1)`;
    });
    await db.exec(`
      INSERT INTO ai_sessions (id, project_id, actor_user_id, client_session_id, tool, started_at, last_seen_at, reported_state, last_state_sequence)
      VALUES ${rows.join(", ")},
        ('fresh', 'prj_a', 'usr_ed', 'fresh', 'claude_code', '${recent}', '${recent}', 'idle', 1);
      INSERT INTO ai_activities (id, session_id, client_activity_id, started_at, ended_at, title, summary, kind)
      VALUES ('act_old', 'old_0000', 'a', '${old}', '${old}', 'Old', 'Old work', 'other'),
        ('act_fresh', 'fresh', 'b', '${recent}', '${recent}', 'Fresh', 'Fresh work', 'other');
      INSERT INTO ai_session_deletions (project_id, actor_user_id, client_session_id, deleted_at)
      VALUES ('prj_a', 'usr_ed', 'long-gone', '${old}'), ('prj_a', 'usr_ed', 'just-gone', '${recent}');
    `);

    await runScheduledWork(env);
    // The oldest batch first; the rest waits for the next run.
    expect(await count("ai_sessions")).toBe(6);
    expect(await db.all("SELECT id FROM ai_activities")).toEqual([{ id: "act_fresh" }]);
    expect(await db.all("SELECT client_session_id FROM ai_session_deletions")).toEqual([
      { client_session_id: "just-gone" },
    ]);
    await runScheduledWork(env);
    expect(await db.all("SELECT id FROM ai_sessions")).toEqual([{ id: "fresh" }]);
  });

  it("goes with its project, and exports what was shared without the clients' ids", async () => {
    await report(editorToken, "cs-export", 1, { act: "act-export" });
    const manifest = await api("POST", "/api/projects/prj_a/export");
    expect(manifest.status).toBe(200);
    expect(manifest.body.kinds).toEqual(expect.arrayContaining(["ai_sessions", "ai_activities"]));
    expect(manifest.body.counts).toMatchObject({ aiSessions: 1, aiActivities: 1 });
    const sessions = await get("/api/projects/prj_a/export/rows?kind=ai_sessions");
    const activities = await get("/api/projects/prj_a/export/rows?kind=ai_activities");
    expect(sessions.body.rows).toEqual([expect.objectContaining({ tool: "claude_code", reportedState: "active" })]);
    expect(activities.body.rows).toEqual([expect.objectContaining({ summary: "Summary of act-export" })]);
    const exported = JSON.stringify([sessions.body, activities.body]);
    expect(exported).not.toContain("cs-export");
    // The client's activity id stands nowhere as a value (the summary only mentions it).
    expect(exported).not.toContain('"act-export"');
    expect(exported).not.toMatch(/clientSessionId|clientActivityId|lastStateSequence/);
    // An editor does not export.
    expect((await get("/api/projects/prj_a/export/rows?kind=ai_activities", editor)).status).toBe(403);

    // A project goes only as a whole (the sample project's removal): its AI Activity, and kept keys, go with it.
    await api("DELETE", `/api/projects/prj_a/ai-activity/sessions/${await sessionId("cs-export")}`, undefined, editor);
    await report(editorToken, "cs-left", 1, { act: "left" });
    await db.exec("DELETE FROM projects WHERE id = 'prj_a'");
    expect(await count("ai_sessions")).toBe(0);
    expect(await count("ai_activities")).toBe(0);
    expect(await count("ai_session_deletions")).toBe(0);
  });

  it("keeps many long sessions of several people apart, with retries and stops, through the list", async () => {
    for (const [token, prefix] of [
      [editorToken, "e"],
      [viewerToken, "o"],
    ] as const) {
      for (let n = 1; n <= 3; n++) {
        const id = `${prefix}${n}`;
        // A day-long session with heartbeats, a resent activity and an end.
        await report(token, id, 1, { startedAt: at(-day + n) });
        for (let sequence = 2; sequence <= 6; sequence++) await report(token, id, sequence, { act: `w${sequence}` });
        await report(token, id, 6, { act: "w6" });
        await report(token, id, 7, { state: "ended" });
      }
    }
    const list = await get("/api/projects/prj_a/ai-activity/sessions?limit=4", editor);
    expect(list.body.items).toHaveLength(4);
    const rest = await get(`/api/projects/prj_a/ai-activity/sessions?limit=4&cursor=${list.body.nextCursor}`, editor);
    expect(rest.body.items).toHaveLength(2);
    expect([...list.body.items, ...rest.body.items].every((item: { state: string }) => item.state === "ended")).toBe(
      true,
    );
    expect(await count("ai_activities")).toBe(6 * 5);
    expect((await get("/api/projects/prj_a/ai-activity/sessions?userId=usr_ot", editor)).body.items).toHaveLength(3);
  });
});
