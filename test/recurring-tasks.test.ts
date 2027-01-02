import { beforeEach, describe, expect, it } from "vitest";
import {
  findDueRecurrencesUseCase,
  recurrenceLimits,
  runRecurrenceUseCase,
} from "../packages/core/src/application/usecases/manage-recurrences";
import type { RecurrenceRunPorts } from "../packages/core/src/ports/recurrences";
import type { Env } from "../packages/cloudflare/src/infrastructure/cloudflare/env";
import { createRecurrenceUseCasePorts } from "../packages/cloudflare/src/infrastructure/database/repositories/recurrence-repository";
import { createTaskUseCasePorts } from "../packages/cloudflare/src/infrastructure/database/repositories/task-repository";
import { createTestDatabase, type TestDatabase, testDialects } from "./support/databases";
import { createApi, signIn } from "./support/api";
import { seedMembers, seedProjects } from "./support/seed";

describe.each(testDialects)("recurring tasks on %s", (dialect) => {
  let env: Env;
  let db: TestDatabase;
  let templateId = "";

  const api = createApi(() => env);

  /** The ports a queue message uses, at a given time; `failCreate` makes that many task writes fail first. */
  function runPorts(now: string, failCreate = 0): RecurrenceRunPorts {
    const tasks = createTaskUseCasePorts(env);
    let failures = failCreate;
    return {
      ...createRecurrenceUseCasePorts(env),
      clock: { now: () => now },
      tasks: {
        ...tasks,
        clock: { now: () => now },
        tasks: {
          ...tasks.tasks,
          create: async (...args) => {
            if (failures-- > 0) throw new Error("database went away");
            return tasks.tasks.create(...args);
          },
        },
      },
      followUps: { request: async () => {} },
    };
  }

  const recurrenceTasks = () =>
    db.all<{
      title: string;
      due_on: string;
      starts_on: string | null;
      source: string;
      assignee_user_id: string | null;
    }>(
      "SELECT title, due_on, starts_on, source, assignee_user_id FROM tasks WHERE source = 'recurrence' ORDER BY due_on",
    );
  const runs = (recurrenceId: string) =>
    db.all<{ occurrence_date: string; status: string }>(
      `SELECT occurrence_date, status FROM task_recurrence_runs WHERE recurrence_id = '${recurrenceId}' ORDER BY occurrence_date`,
    );

  async function createDaily(extra: Record<string, unknown> = {}) {
    const created = await api("POST", "/api/projects/prj_r/recurrences", {
      templateId,
      rule: { freq: "daily" },
      timezone: "Asia/Tokyo",
      startsOn: "2026-01-01",
      dueOffsetDays: 2,
      ...extra,
    });
    expect(created.status).toBe(201);
    return created.body;
  }
  /** Puts the next run at a date's 06:00 in Tokyo, as if the recurrence had been made before it. */
  const setNextRun = (id: string, instant: string) =>
    db.exec(`UPDATE task_recurrences SET next_run_at = '${instant}' WHERE id = '${id}'`);

  beforeEach(async () => {
    db = await createTestDatabase(dialect);
    env = db.env;
    await signIn(env);
    await seedProjects(db, { id: "prj_r", name: "R", slug: "r" });
    await db.exec(`
      INSERT INTO task_statuses (id, project_id, name, color, position, is_done, is_archived) VALUES
        ('todo', 'prj_r', 'Todo', '#64748b', 1, 0, 0), ('done', 'prj_r', 'Done', '#16a34a', 2, 1, 0),
        ('archived', 'prj_r', 'Archived', '#6b7280', 3, 0, 1);
    `);
    const template = await api("POST", "/api/projects/prj_r/task-templates", {
      name: "Backup check",
      title: "Check the backups",
      description: "Open the dashboard",
      priority: "high",
      tags: ["ops"],
    });
    templateId = template.body.id;
  });

  it("creates, lists, changes, pauses, resumes and deletes recurrences, and audits each change", async () => {
    const recurrence = await createDaily({ startsOn: "2099-01-05" });
    expect(recurrence).toMatchObject({
      templateName: "Backup check",
      rule: { version: 1, freq: "daily", interval: 1 },
      nextRunAt: "2099-01-04T21:00:00.000Z",
      startOnOccurrence: true,
      skipIfOpen: false,
    });
    const changed = await api("PATCH", `/api/projects/prj_r/recurrences/${recurrence.id}`, {
      rule: { freq: "weekly", interval: 2, weekdays: [1, 4] },
    });
    // 2099-01-05 is a Monday.
    expect(changed.body.nextRunAt).toBe("2099-01-04T21:00:00.000Z");
    expect((await api("POST", `/api/projects/prj_r/recurrences/${recurrence.id}/pause`)).body.pausedReason).toBe(
      "user",
    );
    expect((await api("POST", `/api/projects/prj_r/recurrences/${recurrence.id}/resume`)).body.pausedAt).toBeNull();
    expect((await api("GET", "/api/projects/prj_r/recurrences")).body).toHaveLength(1);
    expect((await api("DELETE", `/api/projects/prj_r/recurrences/${recurrence.id}`)).status).toBe(204);
    expect((await api("GET", "/api/projects/prj_r/recurrences")).body).toEqual([]);

    const audits = await db.all<{ action: string }>(
      "SELECT action FROM audit_logs WHERE target_type = 'recurrence' ORDER BY action",
    );
    expect(audits.map((row) => row.action)).toEqual([
      "recurrence.create",
      "recurrence.delete",
      "recurrence.pause",
      "recurrence.resume",
      "recurrence.update",
    ]);
  });

  it("refuses a recurrence that would end before it starts, when made and when changed", async () => {
    const dates = (startsOn: string, endsOn: string) => ({
      templateId,
      rule: { freq: "daily" },
      timezone: "UTC",
      startsOn,
      endsOn,
    });
    const refused = { status: 400, body: { error: "recurrence_ends_before_start" } };
    expect(await api("POST", "/api/projects/prj_r/recurrences", dates("2026-03-10", "2026-03-09"))).toEqual(refused);
    expect(await db.get("SELECT COUNT(*) AS n FROM task_recurrences")).toEqual({ n: 0 });
    // Ending on the day it starts is one occurrence, not a mistake.
    const made = await api("POST", "/api/projects/prj_r/recurrences", dates("2026-03-10", "2026-03-10"));
    expect(made.status).toBe(201);
    const path = `/api/projects/prj_r/recurrences/${made.body.id}`;
    // A change is checked against the date it leaves alone.
    expect(await api("PATCH", path, { startsOn: "2026-03-11" })).toEqual(refused);
    expect(await api("PATCH", path, { endsOn: "2026-03-09" })).toEqual(refused);
    expect(await db.get("SELECT starts_on, ends_on FROM task_recurrences")).toEqual({
      starts_on: "2026-03-10",
      ends_on: "2026-03-10",
    });
  });

  it("refuses invalid rules, templates of other projects, and changes by viewers", async () => {
    expect(
      (await api("POST", "/api/projects/prj_r/recurrences", { templateId, rule: { freq: "hourly" }, timezone: "UTC" }))
        .body.error,
    ).toBe("recurrence_rule_invalid");
    expect(
      (
        await api("POST", "/api/projects/prj_r/recurrences", {
          templateId,
          rule: { freq: "daily" },
          timezone: "Mars/Base",
        })
      ).body.error,
    ).toBe("recurrence_timezone_invalid");
    expect(
      (
        await api("POST", "/api/projects/prj_r/recurrences", {
          templateId: "nope",
          rule: { freq: "daily" },
          timezone: "UTC",
        })
      ).body.error,
    ).toBe("template_not_found");
    const recurrence = await createDaily();
    await seedMembers(db, { id: "usr_v", email: "viewer@example.com", name: "Viewer", projects: { prj_r: "viewer" } });
    expect((await api("GET", "/api/projects/prj_r/recurrences", undefined, "viewer@example.com")).status).toBe(200);
    expect(
      (await api("GET", `/api/projects/prj_r/recurrences/${recurrence.id}/runs`, undefined, "viewer@example.com"))
        .status,
    ).toBe(200);
    expect(
      (await api("POST", `/api/projects/prj_r/recurrences/${recurrence.id}/pause`, undefined, "viewer@example.com"))
        .status,
    ).toBe(403);
    expect(
      (await api("DELETE", `/api/projects/prj_r/recurrences/${recurrence.id}`, undefined, "viewer@example.com")).status,
    ).toBe(403);
  });

  it("refuses a wrong-typed assignee, milestone, offset or flag, and keeps what is stored", async () => {
    await seedMembers(db, { id: "usr_e", email: "editor@example.com", name: "Editor", projects: { prj_r: "editor" } });
    const owner = { id: "usr_e" };
    const recurrence = await createDaily({ assigneeUserId: owner.id });
    expect(recurrence.assigneeUserId).toBe(owner.id);
    const patch = (body: unknown) => api("PATCH", `/api/projects/prj_r/recurrences/${recurrence.id}`, body);
    for (const [body, error, field] of [
      [{ assigneeUserId: 5 }, "invalid_field", "assigneeUserId"],
      [{ assigneeUserId: { id: owner.id } }, "invalid_field", "assigneeUserId"],
      [{ milestoneId: ["m"] }, "invalid_field", "milestoneId"],
      [{ milestoneId: true }, "invalid_field", "milestoneId"],
      [{ templateId: 5 }, "recurrence_template_required", "templateId"],
      [{ templateId: " " }, "recurrence_template_required", "templateId"],
      [{ dueOffsetDays: "2" }, "recurrence_due_offset_invalid", "dueOffsetDays"],
      [{ dueOffsetDays: 1.5 }, "recurrence_due_offset_invalid", "dueOffsetDays"],
      [{ dueOffsetDays: -1 }, "recurrence_due_offset_invalid", "dueOffsetDays"],
      [{ skipIfOpen: "false" }, "recurrence_skip_if_open_invalid", "skipIfOpen"],
      [{ startOnOccurrence: 0 }, "recurrence_start_on_occurrence_invalid", "startOnOccurrence"],
    ] as const) {
      expect(await patch(body), JSON.stringify(body)).toMatchObject({ status: 400, body: { error, field } });
    }
    expect(
      await db.get("SELECT assignee_user_id, due_offset_days FROM task_recurrences WHERE id = ?", recurrence.id),
    ).toEqual({ assignee_user_id: owner.id, due_offset_days: 2 });
    // null and "" still clear the assignee.
    expect((await patch({ assigneeUserId: "" })).body.assigneeUserId).toBeNull();
    expect((await patch({ assigneeUserId: owner.id })).body.assigneeUserId).toBe(owner.id);
    expect((await patch({ assigneeUserId: null, milestoneId: null })).body.assigneeUserId).toBeNull();
  });

  it("makes one task for a message handled twice, with the template's values and history as automation", async () => {
    const recurrence = await createDaily();
    await setNextRun(recurrence.id, "2026-03-09T21:00:00.000Z");
    const now = "2026-03-10T01:00:00.000Z";
    const [message] = await findDueRecurrencesUseCase({
      ...createRecurrenceUseCasePorts(env),
      clock: { now: () => now },
    });
    expect(message).toEqual({ type: "recurrence.run", recurrenceId: recurrence.id, occurrenceDate: "2026-03-10" });

    await runRecurrenceUseCase(message!, runPorts(now));
    await runRecurrenceUseCase(message!, runPorts(now));
    expect(await recurrenceTasks()).toEqual([
      {
        title: "Check the backups",
        due_on: "2026-03-12",
        starts_on: "2026-03-10",
        source: "recurrence",
        assignee_user_id: null,
      },
    ]);
    expect(await runs(recurrence.id)).toEqual([{ occurrence_date: "2026-03-10", status: "created" }]);
    const event = await db.get<{ actor_type: string; source: string; operation_id: string }>(
      "SELECT actor_type, source, operation_id FROM task_events WHERE field = 'created' AND operation_id LIKE 'recurrence:%'",
    );
    expect(event).toEqual({
      actor_type: "system",
      source: "automation",
      operation_id: `recurrence:${recurrence.id}:2026-03-10`,
    });
    const made = await db.get<{ id: string }>("SELECT id FROM tasks WHERE source = 'recurrence'");
    expect((await api("GET", `/api/tasks/${made?.id}/recurrence`)).body).toEqual({
      id: recurrence.id,
      templateName: "Backup check",
      occurrenceDate: "2026-03-10",
    });
    const after = await api("GET", "/api/projects/prj_r/recurrences");
    expect(after.body[0]).toMatchObject({ nextRunAt: "2026-03-10T21:00:00.000Z", lastRun: { status: "created" } });
  });

  it("makes one task when a retry follows a failed write, and records a failure after the last attempt", async () => {
    const recurrence = await createDaily();
    await setNextRun(recurrence.id, "2026-03-09T21:00:00.000Z");
    const now = "2026-03-10T01:00:00.000Z";
    const message = { type: "recurrence.run" as const, recurrenceId: recurrence.id, occurrenceDate: "2026-03-10" };
    await expect(runRecurrenceUseCase(message, runPorts(now, 1))).rejects.toThrow("database went away");
    expect(await runs(recurrence.id)).toEqual([{ occurrence_date: "2026-03-10", status: "running" }]);
    await runRecurrenceUseCase(message, runPorts(now));
    await runRecurrenceUseCase(message, runPorts(now));
    expect(await recurrenceTasks()).toHaveLength(1);

    // Another day that fails every time: the fifth attempt records it as failed, and the recurrence moves on.
    const next = { ...message, occurrenceDate: "2026-03-11" };
    const later = "2026-03-11T01:00:00.000Z";
    for (let attempt = 1; attempt < 5; attempt++) {
      await expect(runRecurrenceUseCase(next, runPorts(later, 9))).rejects.toThrow("database went away");
    }
    await runRecurrenceUseCase(next, runPorts(later, 9));
    const failed = await db.get<{ status: string; attempts: number; error: string }>(
      `SELECT status, attempts, error FROM task_recurrence_runs WHERE occurrence_date = '2026-03-11'`,
    );
    expect({ ...failed, attempts: Number(failed?.attempts) }).toEqual({
      status: "failed",
      attempts: 5,
      error: "database went away",
    });
    expect(await recurrenceTasks()).toHaveLength(1);
  });

  it("makes only the latest occurrence after a gap and records the ones before as missed", async () => {
    const recurrence = await createDaily();
    await setNextRun(recurrence.id, "2026-03-04T21:00:00.000Z");
    const now = "2026-03-08T02:00:00.000Z";
    const messages = await findDueRecurrencesUseCase({
      ...createRecurrenceUseCasePorts(env),
      clock: { now: () => now },
    });
    expect(messages.map((message) => message.occurrenceDate)).toEqual(["2026-03-08"]);
    await runRecurrenceUseCase(messages[0]!, runPorts(now));
    expect(await runs(recurrence.id)).toEqual([
      { occurrence_date: "2026-03-05", status: "missed" },
      { occurrence_date: "2026-03-06", status: "missed" },
      { occurrence_date: "2026-03-07", status: "missed" },
      { occurrence_date: "2026-03-08", status: "created" },
    ]);
    expect((await recurrenceTasks()).map((task) => task.due_on)).toEqual(["2026-03-10"]);
  });

  it("skips while the last task is open, when asked to", async () => {
    const recurrence = await createDaily({ skipIfOpen: true, startOnOccurrence: false });
    await setNextRun(recurrence.id, "2026-03-09T21:00:00.000Z");
    await runRecurrenceUseCase(
      { type: "recurrence.run", recurrenceId: recurrence.id, occurrenceDate: "2026-03-10" },
      runPorts("2026-03-10T01:00:00.000Z"),
    );
    await runRecurrenceUseCase(
      { type: "recurrence.run", recurrenceId: recurrence.id, occurrenceDate: "2026-03-11" },
      runPorts("2026-03-11T01:00:00.000Z"),
    );
    expect(await runs(recurrence.id)).toEqual([
      { occurrence_date: "2026-03-10", status: "created" },
      { occurrence_date: "2026-03-11", status: "skipped" },
    ]);
    expect((await recurrenceTasks())[0]?.starts_on).toBeNull();
    await db.exec("UPDATE tasks SET status = 'done' WHERE source = 'recurrence'");
    await runRecurrenceUseCase(
      { type: "recurrence.run", recurrenceId: recurrence.id, occurrenceDate: "2026-03-12" },
      runPorts("2026-03-12T01:00:00.000Z"),
    );
    expect(await recurrenceTasks()).toHaveLength(2);
    // An archived task is not open (core `isOpenTask`): the next one is made.
    await db.exec("UPDATE tasks SET status = 'archived' WHERE source = 'recurrence'");
    await runRecurrenceUseCase(
      { type: "recurrence.run", recurrenceId: recurrence.id, occurrenceDate: "2026-03-13" },
      runPorts("2026-03-13T01:00:00.000Z"),
    );
    expect(await recurrenceTasks()).toHaveLength(3);
    // A task whose status was deleted is open: the next occurrence is skipped.
    await db.exec("UPDATE tasks SET status = 'deleted_status' WHERE source = 'recurrence' AND status = 'todo'");
    await runRecurrenceUseCase(
      { type: "recurrence.run", recurrenceId: recurrence.id, occurrenceDate: "2026-03-14" },
      runPorts("2026-03-14T01:00:00.000Z"),
    );
    expect(await recurrenceTasks()).toHaveLength(3);
    expect((await runs(recurrence.id)).at(-1)).toEqual({ occurrence_date: "2026-03-14", status: "skipped" });
  });

  it("pauses a recurrence whose template is deleted, and makes nothing while paused", async () => {
    const recurrence = await createDaily();
    await setNextRun(recurrence.id, "2026-03-09T21:00:00.000Z");
    expect((await api("DELETE", `/api/projects/prj_r/task-templates/${templateId}`)).status).toBe(204);
    const [listed] = (await api("GET", "/api/projects/prj_r/recurrences")).body;
    expect(listed).toMatchObject({ pausedReason: "template_deleted", templateName: null });
    const now = "2026-03-10T01:00:00.000Z";
    expect(
      await findDueRecurrencesUseCase({ ...createRecurrenceUseCasePorts(env), clock: { now: () => now } }),
    ).toEqual([]);
    await runRecurrenceUseCase(
      { type: "recurrence.run", recurrenceId: recurrence.id, occurrenceDate: "2026-03-10" },
      runPorts(now),
    );
    expect(await recurrenceTasks()).toEqual([]);
    expect((await api("POST", `/api/projects/prj_r/recurrences/${recurrence.id}/resume`)).body.error).toBe(
      "recurrence_template_missing",
    );
  });

  it("starts again from the next occurrence after a resume", async () => {
    const recurrence = await createDaily({ startsOn: "2026-01-01" });
    await api("POST", `/api/projects/prj_r/recurrences/${recurrence.id}/pause`);
    const resumed = await api("POST", `/api/projects/prj_r/recurrences/${recurrence.id}/resume`);
    // From now: never a run in the past.
    expect(Date.parse(resumed.body.nextRunAt)).toBeGreaterThan(Date.now());
  });

  /** `count` recurrences of a project, written directly, all due at `nextRunAt`. */
  async function insertRecurrences(projectId: string, count: number, nextRunAt: string, prefix = projectId) {
    const rows = Array.from(
      { length: count },
      (_, index) =>
        `('${prefix}_${String(index).padStart(4, "0")}', '${projectId}', '${templateId}', '{"version":1,"freq":"daily","interval":1}', 'UTC', '2026-01-01', '${nextRunAt}', '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z')`,
    );
    await db.exec(
      `INSERT INTO task_recurrences (id, project_id, template_id, rule_json, timezone, starts_on, next_run_at, created_at, updated_at) VALUES ${rows.join(", ")};`,
    );
  }

  it("refuses a recurrence past the project's limit, paused ones counted too", async () => {
    await insertRecurrences("prj_r", recurrenceLimits.perProject - 1, "2099-01-01T00:00:00.000Z");
    await db.exec("UPDATE task_recurrences SET paused_at = '2026-01-01T00:00:00.000Z', paused_reason = 'user'");
    await createDaily({ startsOn: "2099-01-05" });
    const over = await api("POST", "/api/projects/prj_r/recurrences", {
      templateId,
      rule: { freq: "daily" },
      timezone: "UTC",
    });
    expect(over).toMatchObject({
      status: 409,
      body: { error: "recurrence_limit_reached", max: recurrenceLimits.perProject },
    });
    expect(Number((await db.get<{ n: number }>("SELECT COUNT(*) AS n FROM task_recurrences"))?.n)).toBe(
      recurrenceLimits.perProject,
    );
  });

  it("lets projects take turns in a cron pass, so one project's many due recurrences cannot hold up others", async () => {
    await seedProjects(db, { id: "prj_s", name: "S", slug: "s" });
    // Many in one project, due earlier than the other project's one.
    await insertRecurrences("prj_r", 30, "2026-03-01T00:00:00.000Z");
    await insertRecurrences("prj_s", 1, "2026-03-09T00:00:00.000Z");
    const ports = { ...createRecurrenceUseCasePorts(env), clock: { now: () => "2026-03-10T01:00:00.000Z" } };
    const messages = await findDueRecurrencesUseCase(ports, 10, 4);
    expect(messages).toHaveLength(5);
    expect(messages.filter((message) => message.recurrenceId.startsWith("prj_r_"))).toHaveLength(4);
    // Every project's first comes before any project's second.
    expect(messages.slice(0, 2).map((message) => message.recurrenceId)).toEqual(["prj_r_0000", "prj_s_0000"]);
    // With the global limit only, the other project still gets its turn.
    const turns = await findDueRecurrencesUseCase(ports, 2, 100);
    expect(turns.map((message) => message.recurrenceId)).toEqual(["prj_r_0000", "prj_s_0000"]);
  });
});
