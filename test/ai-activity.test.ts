/**
 * AI Activity's sessions and activities (#93, docs/ai-activity.md): the report rules of core, kept by the repository
 * on every database: newer sequences only, `ended` against older reports, idempotent activities, conflicts, atomic
 * writes and project boundaries.
 */
import { beforeEach, describe, expect, it } from "vitest";
import {
  type AiActivityReport,
  type AiSessionReport,
  parseAiActivityReport,
  parseAiSessionReport,
} from "../packages/core/src/domain/ai-activity";
import { ApplicationError } from "../packages/core/src/domain/errors";
import { recordAiActivityReportUseCase } from "../packages/core/src/application/usecases/record-ai-activity";
import type { AiActivityRepository, AiActivityUseCasePorts } from "../packages/core/src/ports/ai-activity";
import { createAiActivityRepository } from "../packages/cloudflare/src/infrastructure/database/repositories/ai-activity-repository";
import { createTestDatabase, type TestDatabase, testDialects } from "./support/databases";
import { seedProjects } from "./support/seed";

const NOW = "2026-12-30T04:00:00.000Z";
const later = (minutes: number) => new Date(Date.parse(NOW) + minutes * 60_000).toISOString();

const sessionReport = (extra: Partial<AiSessionReport> = {}): AiSessionReport => ({
  clientSessionId: "a378b5fe-0000-4000-8000-000000000001",
  tool: "claude_code",
  title: null,
  state: "active",
  sequence: 1,
  startedAt: NOW,
  ...extra,
});
const activityReport = (extra: Partial<AiActivityReport> = {}): AiActivityReport => ({
  clientActivityId: "act-1",
  startedAt: NOW,
  endedAt: later(15),
  title: "Fix the login redirect",
  summary: "Found why the redirect looped and fixed it.",
  outcome: null,
  kind: "implementation",
  ...extra,
});

describe("parsing a report", () => {
  const session = {
    clientSessionId: "a378b5fe-0000-4000-8000-000000000001",
    tool: "claude_code",
    state: "idle",
    sequence: 3,
    startedAt: "2026-12-30T13:00:00.750+09:00",
  };
  const code = (run: () => unknown) => {
    try {
      run();
    } catch (error) {
      return error instanceof ApplicationError
        ? `${error.code}:${(error.details as { field?: string })?.field}`
        : error;
    }
    return "accepted";
  };

  it("takes a session's fields, its start in UTC to the second", () => {
    expect(parseAiSessionReport({ ...session, title: "  Login fix " }, NOW)).toEqual({
      ...session,
      title: "Login fix",
      startedAt: "2026-12-30T04:00:00.000Z",
    });
  });

  it("refuses ids, tools, states, sequences and times outside their shape", () => {
    const parse = (extra: Record<string, unknown>) => code(() => parseAiSessionReport({ ...session, ...extra }, NOW));
    expect(parse({ clientSessionId: "../x" })).toBe("invalid_ai_client_id:clientSessionId");
    expect(parse({ clientSessionId: "x".repeat(129) })).toBe("invalid_ai_client_id:clientSessionId");
    expect(parse({ tool: "Claude Code" })).toBe("invalid_ai_tool:tool");
    expect(parse({ state: "done" })).toBe("invalid_ai_state:state");
    expect(parse({ sequence: 0 })).toBe("invalid_ai_sequence:sequence");
    expect(parse({ sequence: 2 ** 31 })).toBe("invalid_ai_sequence:sequence");
    expect(parse({ sequence: "4" })).toBe("invalid_ai_sequence:sequence");
    expect(parse({ startedAt: "2026-12-30 04:00" })).toBe("invalid_ai_time:startedAt");
    expect(parse({ startedAt: "2026-12-30T04:00:00" })).toBe("invalid_ai_time:startedAt");
    expect(parse({ startedAt: later(6) })).toBe("ai_time_in_future:startedAt");
    expect(parse({ startedAt: later(4) })).toBe("accepted");
    expect(parse({ title: "x".repeat(121) })).toBe("value_too_long:title");
  });

  it("takes an activity of at most a day with a title, a summary and a known kind", () => {
    const activity = {
      clientActivityId: "a1",
      startedAt: NOW,
      endedAt: later(15),
      title: "T",
      summary: " S ",
      kind: "review",
    };
    expect(parseAiActivityReport(activity, later(20))).toEqual({ ...activity, summary: "S", outcome: null });
    const parse = (extra: Record<string, unknown>) =>
      code(() => parseAiActivityReport({ ...activity, ...extra }, later(20)));
    expect(parse({ endedAt: later(-1) })).toBe("invalid_ai_activity_period:activity.endedAt");
    expect(parse({ startedAt: later(-24 * 60 - 1), endedAt: NOW })).toBe("invalid_ai_activity_period:activity.endedAt");
    expect(parse({ summary: "  " })).toBe("value_required:activity.summary");
    expect(parse({ summary: "s".repeat(2001) })).toBe("value_too_long:activity.summary");
    expect(parse({ outcome: "o".repeat(1001) })).toBe("value_too_long:activity.outcome");
    expect(parse({ title: "a\nb" })).toBe("invalid_text:activity.title");
    expect(parse({ kind: "deploy" })).toBe("invalid_ai_activity_kind:activity.kind");
  });
});

describe.each(testDialects)("AI activity on %s", (dialect) => {
  let db: TestDatabase;
  let repository: AiActivityRepository;
  let clock: string;
  let ids: number;
  const ports = (aiActivity: AiActivityRepository = repository): AiActivityUseCasePorts => ({
    ids: { create: () => `id_${String(++ids).padStart(3, "0")}` },
    clock: { now: () => clock },
    aiActivity,
  });
  const report = (
    session: Partial<AiSessionReport> = {},
    activity: AiActivityReport | null = null,
    where: { projectId?: string; actorUserId?: string } = {},
    using?: AiActivityUseCasePorts,
  ) =>
    recordAiActivityReportUseCase(
      {
        projectId: where.projectId ?? "prj_a",
        actorUserId: where.actorUserId ?? "usr_mia",
        session: sessionReport(session),
        activity,
      },
      using ?? ports(),
    );
  const sessions = () =>
    db.all<{
      id: string;
      reported_state: string;
      last_state_sequence: number;
      last_seen_at: string;
      ended_at: string | null;
    }>("SELECT id, reported_state, last_state_sequence, last_seen_at, ended_at FROM ai_sessions ORDER BY id");
  const activityCount = async () => Number((await db.get<{ n: number }>("SELECT COUNT(*) AS n FROM ai_activities"))?.n);

  beforeEach(async () => {
    db = await createTestDatabase(dialect);
    repository = createAiActivityRepository(db.env);
    clock = NOW;
    ids = 0;
    await db.exec(
      "INSERT INTO users (id, email, name) VALUES ('usr_mia', 'mia@example.com', 'Mia'), ('usr_ken', 'ken@example.com', 'Ken')",
    );
    await seedProjects(db, { id: "prj_a", name: "A", slug: "a" }, { id: "prj_b", name: "B", slug: "b" });
  });

  it("records a session and its activity in a project without any task", async () => {
    expect(Number((await db.get<{ n: number }>("SELECT COUNT(*) AS n FROM tasks WHERE project_id = 'prj_a'"))?.n)).toBe(
      0,
    );
    const result = await report({ title: "Login fix" }, activityReport());
    expect(result).toMatchObject({ applied: true, activity: "stored" });
    expect(result.session).toEqual({
      id: "id_001",
      projectId: "prj_a",
      actorUserId: "usr_mia",
      clientSessionId: "a378b5fe-0000-4000-8000-000000000001",
      tool: "claude_code",
      title: "Login fix",
      startedAt: NOW,
      lastSeenAt: NOW,
      reportedState: "active",
      lastStateSequence: 1,
      endedAt: null,
      createdAt: NOW,
      updatedAt: NOW,
    });
    expect(await repository.listActivities("id_001", { limit: 10 })).toEqual([
      { ...activityReport(), id: "id_002", sessionId: "id_001", createdAt: NOW },
    ]);
  });

  it("tells sessions apart by person, project and client id", async () => {
    await report();
    await report({ clientSessionId: "second" });
    await report({}, null, { actorUserId: "usr_ken" });
    await report({}, null, { projectId: "prj_b" });
    expect((await sessions()).length).toBe(4);
    const inA = await repository.listSessions("prj_a", { limit: 10 });
    expect(inA.map((session) => [session.actorUserId, session.clientSessionId]).sort()).toEqual([
      ["usr_ken", "a378b5fe-0000-4000-8000-000000000001"],
      ["usr_mia", "a378b5fe-0000-4000-8000-000000000001"],
      ["usr_mia", "second"],
    ]);
    expect((await repository.listSessions("prj_b", { limit: 10 })).length).toBe(1);
  });

  it("applies only newer sequences: a stale or repeated report changes nothing, not even last seen", async () => {
    await report({ state: "active", sequence: 5 });
    clock = later(10);
    expect(await report({ state: "idle", sequence: 5 })).toMatchObject({ applied: false });
    expect(await report({ state: "idle", sequence: 3 })).toMatchObject({ applied: false });
    expect(await sessions()).toEqual([
      expect.objectContaining({
        reported_state: "active",
        last_state_sequence: 5,
        last_seen_at: "2026-12-30 04:00:00",
      }),
    ]);
    expect(await report({ state: "idle", sequence: 6 })).toMatchObject({ applied: true });
    expect(await sessions()).toEqual([
      expect.objectContaining({ reported_state: "idle", last_state_sequence: 6, last_seen_at: "2026-12-30 04:10:00" }),
    ]);
  });

  it("keeps ended against older reports, and reopens on a newer one (a resumed session)", async () => {
    await report({ sequence: 1 });
    clock = later(5);
    await report({ state: "ended", sequence: 4 });
    expect(await sessions()).toEqual([
      expect.objectContaining({ reported_state: "ended", ended_at: "2026-12-30 04:05:00" }),
    ]);
    clock = later(6);
    expect(await report({ state: "active", sequence: 3 })).toMatchObject({ applied: false });
    expect((await sessions())[0]).toMatchObject({ reported_state: "ended", ended_at: "2026-12-30 04:05:00" });
    clock = later(30);
    expect(await report({ state: "active", sequence: 5 })).toMatchObject({ applied: true });
    expect((await sessions())[0]).toMatchObject({ reported_state: "active", ended_at: null });
  });

  it("stores an activity once, takes a resend as a duplicate, and refuses other content under its id", async () => {
    await report({ sequence: 1 }, activityReport());
    expect(await report({ sequence: 1 }, activityReport())).toMatchObject({ activity: "duplicate", applied: false });
    expect(await activityCount()).toBe(1);
    await expect(report({ sequence: 2 }, activityReport({ summary: "Something else." }))).rejects.toMatchObject({
      code: "ai_activity_conflict",
      status: 409,
    });
    expect(await activityCount()).toBe(1);
    // The conflict wrote nothing: the newer state of that report was not applied either.
    expect((await sessions())[0]).toMatchObject({ last_state_sequence: 1 });
  });

  it("stores a late activity after the session ended, with a stale state", async () => {
    await report({ state: "ended", sequence: 9 });
    const result = await report({ state: "active", sequence: 7 }, activityReport({ clientActivityId: "late" }));
    expect(result).toMatchObject({ applied: false, activity: "stored" });
    expect(result.session.reportedState).toBe("ended");
    expect(await activityCount()).toBe(1);
  });

  it("writes nothing when the activity cannot be stored: the session's change rolls back with it", async () => {
    await report({ sequence: 1 }, activityReport({ clientActivityId: "first" }));
    // The next id the use case makes for the activity is one that exists already: its insert fails in the batch.
    const failing = ports();
    failing.ids = { create: () => "id_002" };
    clock = later(3);
    await expect(
      report({ state: "idle", sequence: 2 }, activityReport({ clientActivityId: "second" }), {}, failing),
      // The primary key refuses it: "UNIQUE constraint failed" (D1), "duplicate key value" (PostgreSQL).
    ).rejects.toThrow(/unique|duplicate/i);
    expect((await sessions())[0]).toMatchObject({ reported_state: "active", last_state_sequence: 1 });
    expect(await activityCount()).toBe(1);
  });

  it("applies the highest of reports sent at once, and stores each activity once", async () => {
    const results = await Promise.all(
      [3, 1, 5, 2, 4].map((sequence) =>
        report(
          { state: sequence === 5 ? "idle" : "active", sequence },
          activityReport({ clientActivityId: `act-${sequence % 2}` }),
        ),
      ),
    );
    expect(await sessions()).toEqual([expect.objectContaining({ reported_state: "idle", last_state_sequence: 5 })]);
    expect(await activityCount()).toBe(2);
    expect(results.filter((result) => result.activity === "stored").length).toBe(2);
  });

  it("decides again when another report wrote the session between its read and its write", async () => {
    await report({ sequence: 1 });
    let interfered = false;
    // A repository that lets another report (sequence 3) in just before this one writes.
    const racing: AiActivityRepository = {
      ...repository,
      saveReport: async (key, write, activity) => {
        if (!interfered) {
          interfered = true;
          await report({ state: "idle", sequence: 3 });
        }
        return repository.saveReport(key, write, activity);
      },
    };
    expect(await report({ state: "ended", sequence: 2 }, null, {}, ports(racing))).toMatchObject({ applied: false });
    expect((await sessions())[0]).toMatchObject({ reported_state: "idle", last_state_sequence: 3 });
    expect(await report({ state: "ended", sequence: 4 }, null, {}, ports(racing))).toMatchObject({ applied: true });
  });

  it("gives up with 409 ai_session_busy when other reports keep writing the session first", async () => {
    await report({ sequence: 1 });
    let tries = 0;
    let sequence = 100;
    // Every time this report is about to write, another one (always newer than the last) gets in first.
    const crowded: AiActivityRepository = {
      ...repository,
      saveReport: async (key, write, activity) => {
        tries += 1;
        await report({ sequence: ++sequence });
        return repository.saveReport(key, write, activity);
      },
    };
    const late = report({ state: "ended", sequence: 1000 }, activityReport(), {}, ports(crowded));
    await expect(late).rejects.toMatchObject({ code: "ai_session_busy", status: 409 });
    // Decided five times, never applied: the session is as the others left it.
    expect(tries).toBe(5);
    expect(await sessions()).toEqual([expect.objectContaining({ reported_state: "active", last_state_sequence: 105 })]);
    // The activity sent with it was stored once, on the first try: the client's retry finds it there.
    expect(await activityCount()).toBe(1);
    expect(await report({ state: "ended", sequence: 1000 }, activityReport())).toMatchObject({
      applied: true,
      activity: "duplicate",
    });
  });

  it("pages a project's sessions by start, and a session's activities by end", async () => {
    for (const [index, name] of ["s1", "s2", "s3"].entries()) {
      clock = later(index);
      await report({ clientSessionId: name, state: index === 1 ? "idle" : "active", startedAt: later(index) });
    }
    // A later report from the oldest session does not move it between pages.
    clock = later(5);
    await report({ clientSessionId: "s1", sequence: 2 });
    const first = await repository.listSessions("prj_a", { limit: 2 });
    expect(first.map((session) => session.clientSessionId)).toEqual(["s3", "s2"]);
    const last = first.at(-1)!;
    const next = await repository.listSessions("prj_a", {
      limit: 2,
      before: { startedAt: last.startedAt, id: last.id },
    });
    expect(next.map((session) => session.clientSessionId)).toEqual(["s1"]);
    expect(
      (await repository.listSessions("prj_a", { limit: 10, state: "idle" })).map((s) => s.clientSessionId),
    ).toEqual(["s2"]);

    clock = later(60);
    for (const index of [1, 2, 3]) {
      await report(
        { clientSessionId: "s1", sequence: 2 + index },
        activityReport({ clientActivityId: `a${index}`, endedAt: later(index * 10) }),
      );
    }
    const s1 = next[0]!;
    const page = await repository.listActivities(s1.id, { limit: 2 });
    expect(page.map((activity) => activity.clientActivityId)).toEqual(["a3", "a2"]);
    const rest = await repository.listActivities(s1.id, {
      limit: 2,
      before: { endedAt: page[1]!.endedAt, id: page[1]!.id },
    });
    expect(rest.map((activity) => activity.clientActivityId)).toEqual(["a1"]);
  });

  it("removes a project's sessions and activities with the project", async () => {
    await report({}, activityReport());
    await db.exec("DELETE FROM projects WHERE id = 'prj_a'");
    expect(await sessions()).toEqual([]);
    expect(await activityCount()).toBe(0);
  });
});
