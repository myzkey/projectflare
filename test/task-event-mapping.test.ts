import { beforeEach, describe, expect, it } from "vitest";
import type { InboxNotification } from "../packages/core/src/domain/inbox";
import type { ProjectReport } from "../packages/core/src/domain/project-report";
import type { TaskEvent } from "../packages/core/src/domain/task-history";
import type { AutomationQueueMessage } from "../packages/core/src/ports/queue";
import { database } from "../packages/cloudflare/src/infrastructure/database/database";
import { createAutomationRepository } from "../packages/cloudflare/src/infrastructure/database/repositories/automation-repository";
import { createInboxRepository } from "../packages/cloudflare/src/infrastructure/database/repositories/inbox-repository";
import { inboxNotificationFromRow } from "../packages/cloudflare/src/infrastructure/database/repositories/inbox-mapper";
import { insertTaskOutbox } from "../packages/cloudflare/src/infrastructure/database/repositories/outbox-repository";
import {
  metricsTaskFromRow,
  statusChangeFromRow,
  taskEventFromRow,
} from "../packages/cloudflare/src/infrastructure/database/repositories/task-event-mapper";
import { createTaskHistoryRepository } from "../packages/cloudflare/src/infrastructure/database/repositories/task-history-repository";
import { insertTaskEvents } from "../packages/cloudflare/src/infrastructure/database/repositories/task-repository";
import {
  automationMessageFromJson,
  automationMessageToJson,
  readTaskChangedPayload,
} from "../packages/cloudflare/src/infrastructure/task-event-json";
import { presentInboxNotification, presentInboxPage } from "../packages/cloudflare/src/presentation/inbox-presenter";
import { presentTaskTimeline } from "../packages/cloudflare/src/presentation/task-collaboration-presenter";
import {
  presentProjectReport,
  presentTaskEvents,
} from "../packages/cloudflare/src/presentation/task-history-presenter";
import { createTestDatabase, type TestDatabase, testDialects } from "./support/databases";

const now = "2026-06-01T09:30:00.000Z";

const event = (overrides: Partial<TaskEvent> = {}): TaskEvent => ({
  id: "e1",
  taskId: "t1",
  projectId: "p1",
  field: "status",
  oldValue: "todo",
  newValue: "done",
  actorUserId: "u1",
  actorType: "user",
  source: "ui",
  operationId: "op1",
  automationDepth: 0,
  occurredAt: now,
  ...overrides,
});

/** The event as the outbox, the queue and the REST history have always sent it. */
const eventJson = {
  id: "e1",
  task_id: "t1",
  project_id: "p1",
  field: "status",
  old_value: "todo",
  new_value: "done",
  actor_user_id: "u1",
  actor_type: "user",
  source: "ui",
  operation_id: "op1",
  automation_depth: 0,
  occurred_at: now,
};

const notification = (overrides: Partial<InboxNotification> = {}): InboxNotification => ({
  id: "n1",
  workspaceId: "w1",
  userId: "u1",
  kind: "assigned",
  projectId: "p1",
  taskId: "t1",
  commentId: null,
  actorUserId: "u2",
  excerpt: null,
  readAt: null,
  createdAt: now,
  ...overrides,
});

describe.each(testDialects)("the task history's mappers on %s", (dialect) => {
  let db: TestDatabase;

  beforeEach(async () => {
    db = await createTestDatabase(dialect);
    await db.exec(`
      INSERT INTO users (id, email, name) VALUES ('u1', 'u1@example.com', 'Uma'), ('u2', 'u2@example.com', 'Ken');
      INSERT INTO workspaces (id, name) VALUES ('w1', 'W1');
      INSERT INTO workspace_members (workspace_id, user_id, role) VALUES ('w1', 'u1', 'owner'), ('w1', 'u2', 'member');
      INSERT INTO projects (id, workspace_id, name, slug, key) VALUES ('p1', 'w1', 'P', 'p', 'PF');
      INSERT INTO tasks (id, project_id, title, status, number, created_at) VALUES
        ('t1', 'p1', 'Spec', 'done', 7, '2026-05-01 00:00:00');
    `);
  });

  it("writes an event to its columns (values as JSON text) and reads the same event back, with its actor's name", async () => {
    const { db: kysely, batch } = database(db.env);
    const tags = event({
      id: "e2",
      field: "tags",
      oldValue: [],
      newValue: ["ios"],
      occurredAt: "2026-06-01T09:31:00.000Z",
    });
    await batch(insertTaskEvents(kysely, [event(), tags]));
    expect(await db.get("SELECT * FROM task_events WHERE id = 'e1'")).toEqual({
      id: "e1",
      task_id: "t1",
      project_id: "p1",
      field: "status",
      old_value_json: '"todo"',
      new_value_json: '"done"',
      actor_user_id: "u1",
      actor_type: "user",
      source: "ui",
      operation_id: "op1",
      automation_depth: 0,
      occurred_at: now,
    });
    const history = createTaskHistoryRepository(db.env);
    const read = await history.listTaskEvents("t1", { limit: 10, before: null });
    expect(read).toEqual([
      { ...tags, actorName: "Uma" },
      { ...event(), actorName: "Uma" },
    ]);
    expect(typeof read[0]?.automationDepth).toBe("number");

    // The read models built from them.
    expect(
      await history.listStatusChanges("p1", { since: "2026-01-01T00:00:00.000Z" }, { limit: 10, keep: "newest" }),
    ).toEqual([{ taskId: "t1", from: "todo", to: "done", at: now }]);
    expect(await history.listMetricsTasks("p1", "2026-01-01T00:00:00.000Z")).toEqual([
      { id: "t1", status: "done", createdAt: "2026-05-01T00:00:00Z" },
    ]);
  });

  it("keeps a change's events in the outbox under the names they have always had, and reads them back", async () => {
    const { db: kysely, batch } = database(db.env);
    const events = [
      event(),
      event({ id: "e3", field: "priority", oldValue: "low", newValue: "high", rootOperationId: "op0" }),
    ];
    await batch(insertTaskOutbox(kysely, events));
    const row = (await db.get("SELECT payload_json FROM outbox_messages WHERE id = 'obx_e1'")) as {
      payload_json: string;
    };
    expect(JSON.parse(row.payload_json)).toEqual({
      projectId: "p1",
      taskId: "t1",
      events: [
        eventJson,
        { ...eventJson, id: "e3", field: "priority", old_value: "low", new_value: "high", root_operation_id: "op0" },
      ],
    });
    expect(readTaskChangedPayload(row.payload_json)).toEqual({ projectId: "p1", taskId: "t1", events });
  });

  it("keeps a run's message with its events under their names, and reads it back as entities", async () => {
    await db.exec(`
      INSERT INTO automation_rules (id, project_id, name, enabled, trigger_json, conditions_json, actions_json)
      VALUES ('r1', 'p1', 'Done', 1, '{"type":"task.status_changed"}', '[]', '[]');
    `);
    const message: AutomationQueueMessage = {
      type: "automation.evaluate",
      projectId: "p1",
      taskId: "t1",
      trigger: { kind: "events", events: [event()] },
    };
    const automation = createAutomationRepository(db.env);
    const run = await automation.claimRun({
      id: "run_1",
      ruleId: "r1",
      projectId: "p1",
      taskId: "t1",
      triggerKey: "op:op1:t1",
      now,
      leaseExpiresAt: now,
      actions: [],
      message,
    });
    const stored = (await db.get("SELECT message_json FROM automation_runs")) as { message_json: string };
    expect(JSON.parse(stored.message_json)).toEqual({ ...message, trigger: { kind: "events", events: [eventJson] } });
    expect((await automation.findRun("p1", run?.id as string))?.message).toEqual(message);
  });

  it("writes a notification to its columns and reads it back, listed with its task and project", async () => {
    const inbox = createInboxRepository(db.env);
    await inbox.create([notification()]);
    expect(await db.get("SELECT * FROM inbox_notifications")).toEqual({
      id: "n1",
      workspace_id: "w1",
      user_id: "u1",
      kind: "assigned",
      project_id: "p1",
      task_id: "t1",
      comment_id: null,
      actor_user_id: "u2",
      excerpt: null,
      read_at: null,
      created_at: now,
    });
    expect(await inbox.find("u1", "n1")).toEqual(notification());
    expect(await inbox.list("u1", "w1", { projectIds: ["p1"], limit: 10, unreadOnly: false })).toEqual([
      notification({ actorName: "Ken", taskTitle: "Spec", taskKey: "PF-7", projectName: "P", projectSlug: "p" }),
    ]);
  });
});

describe("the task history's row mappers", () => {
  it("read numbers as numbers and times as UTC, whatever the database gives", () => {
    expect(
      taskEventFromRow({
        id: "e1",
        task_id: "t1",
        project_id: "p1",
        field: "status",
        old_value_json: null,
        new_value_json: "not json",
        actor_user_id: null,
        actor_type: "system",
        source: "api",
        operation_id: "op1",
        automation_depth: "2",
        occurred_at: now,
      }),
    ).toEqual(
      event({
        oldValue: null,
        newValue: "not json",
        actorUserId: null,
        actorType: "system",
        source: "api",
        automationDepth: 2,
      }),
    );
    expect(statusChangeFromRow({ task_id: "t1", old_value_json: null, new_value_json: '"done"', at: now })).toEqual({
      taskId: "t1",
      from: null,
      to: "done",
      at: now,
    });
    expect(metricsTaskFromRow({ id: "t1", status: "todo", created_at: "2026-05-01 00:00:00" })).toEqual({
      id: "t1",
      status: "todo",
      createdAt: "2026-05-01T00:00:00Z",
    });
    expect(
      inboxNotificationFromRow({
        id: "n1",
        workspace_id: "w1",
        user_id: "u1",
        kind: "assigned",
        project_id: "p1",
        task_id: "t1",
        comment_id: null,
        actor_user_id: "u2",
        excerpt: null,
        read_at: null,
        created_at: now,
      }),
    ).toEqual(notification());
  });

  it("send an automation's message on the queue with its events under their names, and read it back", () => {
    const message: AutomationQueueMessage = {
      type: "automation.evaluate",
      projectId: "p1",
      taskId: "t1",
      trigger: { kind: "events", events: [event({ rootOperationId: "op0" })] },
      ruleId: "r1",
    };
    const json = automationMessageToJson(message);
    expect(json).toEqual({
      ...message,
      trigger: { kind: "events", events: [{ ...eventJson, root_operation_id: "op0" }] },
    });
    expect(automationMessageFromJson(JSON.parse(JSON.stringify(json)))).toEqual(message);
    const overdue: AutomationQueueMessage = { ...message, trigger: { kind: "overdue", dueOn: "2026-06-01" } };
    expect(automationMessageToJson(overdue)).toEqual(overdue);
    expect(automationMessageFromJson(automationMessageToJson(overdue))).toEqual(overdue);
  });
});

describe("the task history's presenters", () => {
  it("show recorded changes as clients have always read them, the actor's name when it was read", () => {
    expect(presentTaskEvents([event(), { ...event(), actorName: "Uma" }])).toEqual([
      eventJson,
      { ...eventJson, actor_name: "Uma" },
    ]);
    expect(presentTaskTimeline([{ kind: "event", at: now, event: event() }])).toEqual([
      { kind: "event", at: now, event: eventJson },
    ]);
  });

  it("show a report with today's keys", () => {
    const task = { id: "t1", taskKey: "PF-7", title: "Spec", status: "done", assigneeName: "Uma", dueOn: "2026-06-02" };
    const report: ProjectReport = {
      from: "2026-05-01T00:00:00.000Z",
      to: "2026-06-01T00:00:00.000Z",
      created: [task],
      completed: [{ ...task, completedAt: now }],
      transitions: [{ status: "done", count: 1 }],
      openWithDueDate: [{ ...task, status: "todo" }],
      flow: { completedCount: 1, medianLeadTimeHours: 2, medianCycleTimeHours: null, reworkCount: 0 },
      truncated: false,
    };
    const taskJson = {
      id: "t1",
      task_key: "PF-7",
      title: "Spec",
      status: "done",
      assignee_name: "Uma",
      due_on: "2026-06-02",
    };
    expect(presentProjectReport(report)).toEqual({
      from: "2026-05-01T00:00:00.000Z",
      to: "2026-06-01T00:00:00.000Z",
      created: [taskJson],
      completed: [{ ...taskJson, completed_at: now }],
      transitions: [{ status: "done", count: 1 }],
      open_with_due_date: [{ ...taskJson, status: "todo" }],
      flow: { completed_count: 1, median_lead_time_hours: 2, median_cycle_time_hours: null, rework_count: 0 },
      truncated: false,
    });
  });

  it("show the inbox with today's keys, leaving out what was not read", () => {
    const json = {
      id: "n1",
      workspace_id: "w1",
      user_id: "u1",
      kind: "assigned",
      project_id: "p1",
      task_id: "t1",
      comment_id: null,
      actor_user_id: "u2",
      excerpt: null,
      read_at: null,
      created_at: now,
    };
    expect(presentInboxNotification(notification())).toEqual(json);
    expect(
      presentInboxPage({
        items: [notification({ actorName: "Ken", taskKey: "PF-7" })],
        unreadCount: 1,
        hasMore: false,
      }),
    ).toEqual({ items: [{ ...json, actor_name: "Ken", task_key: "PF-7" }], unread_count: 1, has_more: false });
  });
});
