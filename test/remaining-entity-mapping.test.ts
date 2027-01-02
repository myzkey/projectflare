import { beforeEach, describe, expect, it } from "vitest";
import { createApiTokenRepository } from "../packages/cloudflare/src/infrastructure/database/repositories/api-token-repository";
import {
  createAuditLogReaderRepository,
  createAuditLog,
} from "../packages/cloudflare/src/infrastructure/database/repositories/audit-log-repository";
import { automationRuleFromRow } from "../packages/cloudflare/src/infrastructure/database/repositories/automation-mapper";
import { createAutomationRepository } from "../packages/cloudflare/src/infrastructure/database/repositories/automation-repository";
import { createGitHubRepositoryStore } from "../packages/cloudflare/src/infrastructure/database/repositories/github-repository";
import { createNotificationRepository } from "../packages/cloudflare/src/infrastructure/database/repositories/notification-repository";
import { createPluginRepository } from "../packages/cloudflare/src/infrastructure/database/repositories/plugin-repository";
import { recurrenceFromRow } from "../packages/cloudflare/src/infrastructure/database/repositories/recurrence-mapper";
import { createRecurrenceRepository } from "../packages/cloudflare/src/infrastructure/database/repositories/recurrence-repository";
import { createSavedViewRepository } from "../packages/cloudflare/src/infrastructure/database/repositories/saved-view-repository";
import { createTaskTemplateRepository } from "../packages/cloudflare/src/infrastructure/database/repositories/task-template-repository";
import { createWebhookEndpointStore } from "../packages/cloudflare/src/infrastructure/database/repositories/webhook-endpoint-repository";
import { createWebhookEventRepository } from "../packages/cloudflare/src/infrastructure/database/repositories/webhook-event-repository";
import {
  webhookEndpointFromRow,
  webhookEndpointRecordFromRow,
} from "../packages/cloudflare/src/infrastructure/database/repositories/webhook-mapper";
import { presentApiToken } from "../packages/cloudflare/src/presentation/api-token-presenter";
import { presentAuditLogRecords } from "../packages/cloudflare/src/presentation/audit-log-presenter";
import {
  presentAutomationRule,
  presentAutomationRun,
} from "../packages/cloudflare/src/presentation/automation-presenter";
import { presentGitHubRepository } from "../packages/cloudflare/src/presentation/github-repository-presenter";
import {
  presentNotificationChannel,
  presentNotifications,
} from "../packages/cloudflare/src/presentation/notification-presenter";
import { presentInstalledPlugin } from "../packages/cloudflare/src/presentation/plugin-presenter";
import {
  presentRecurrence,
  presentRecurrenceRun,
  presentTaskRecurrenceOrigin,
} from "../packages/cloudflare/src/presentation/recurrence-presenter";
import { presentSavedView } from "../packages/cloudflare/src/presentation/saved-view-presenter";
import { presentTaskTemplate } from "../packages/cloudflare/src/presentation/task-template-presenter";
import {
  presentGitHubEventSummaries,
  presentWebhookEndpoint,
  presentWebhookEventSummaries,
} from "../packages/cloudflare/src/presentation/webhook-presenter";
import type { ApiToken } from "../packages/core/src/domain/api-token";
import type { AutomationRule } from "../packages/core/src/domain/automation";
import type { Notification, NotificationChannel } from "../packages/core/src/domain/notification";
import type { Recurrence } from "../packages/core/src/domain/recurrence";
import type { SavedView } from "../packages/core/src/domain/saved-view";
import type { TaskTemplate } from "../packages/core/src/domain/task-template";
import { finishWebhookEvent, type WebhookEndpoint } from "../packages/core/src/domain/webhook";
import { createTestDatabase, type TestDatabase, testDialects } from "./support/databases";

const now = "2026-06-01T09:30:00.000Z";
const stored = "2026-06-01 09:30:00";
const later = "2026-06-02T00:00:00.000Z";

describe.each(testDialects)("the remaining aggregates' mappers on %s", (dialect) => {
  let db: TestDatabase;

  beforeEach(async () => {
    db = await createTestDatabase(dialect);
    await db.exec(`
      INSERT INTO users (id, email, name) VALUES ('u1', 'u1@example.com', 'Uma');
      INSERT INTO workspaces (id, name) VALUES ('w1', 'W1');
      INSERT INTO projects (id, workspace_id, name, slug) VALUES ('p1', 'w1', 'P', 'p');
      INSERT INTO task_categories (id, project_id, name, color) VALUES ('c1', 'p1', 'Bug', '#ef4444');
      INSERT INTO tasks (id, project_id, title, status) VALUES ('t1', 'p1', 'One', 'todo');
    `);
  });

  it("writes a saved view to its columns and reads the same view back", async () => {
    const views = createSavedViewRepository(db.env);
    const view: SavedView = {
      id: "v1",
      projectId: "p1",
      ownerUserId: "u1",
      name: "Mine",
      layout: "board",
      state: { version: 1, params: { filter: "open" } },
      position: 2,
      createdByUserId: "u1",
      createdAt: now,
      updatedAt: now,
    };
    await views.create(view, 50);
    expect(await db.get("SELECT * FROM saved_views WHERE id = 'v1'")).toEqual({
      id: "v1",
      project_id: "p1",
      owner_user_id: "u1",
      name: "Mine",
      layout: "board",
      state_json: '{"version":1,"params":{"filter":"open"}}',
      position: 2,
      created_by_user_id: "u1",
      created_at: now,
      updated_at: now,
    });
    expect(await views.find("v1")).toEqual(view);
    await views.update("v1", {
      name: "Shared",
      layout: "list",
      state: view.state,
      ownerUserId: null,
      position: 1,
      updatedAt: later,
    });
    expect(await views.listOwnAndShared("p1", "u2")).toEqual([
      { ...view, name: "Shared", layout: "list", ownerUserId: null, position: 1, updatedAt: later },
    ]);
  });

  it("creates or moves a saved view only while its group holds fewer than the limit, counting in the write", async () => {
    await db.exec("INSERT INTO users (id, email, name) VALUES ('u2', 'u2@example.com', 'Ugo')");
    const views = createSavedViewRepository(db.env);
    const view = (id: string, ownerUserId: string | null): SavedView => ({
      id,
      projectId: "p1",
      ownerUserId,
      name: id,
      layout: "board",
      state: { version: 1, params: {} },
      position: 1,
      createdByUserId: "u1",
      createdAt: now,
      updatedAt: now,
    });
    const count = async (owner: string | null) =>
      Number(
        (
          await db.get(
            owner === null
              ? "SELECT COUNT(*) AS n FROM saved_views WHERE project_id = 'p1' AND owner_user_id IS NULL"
              : "SELECT COUNT(*) AS n FROM saved_views WHERE project_id = 'p1' AND owner_user_id = ?",
            ...(owner === null ? [] : [owner]),
          )
        )?.n,
      );
    // Each group has its own limit: u1's views, u2's, and the shared ones.
    await expect(views.create(view("a1", "u1"), 2)).resolves.toBe(true);
    const made = await Promise.all(["a2", "a3", "a4"].map((id) => views.create(view(id, "u1"), 2)));
    expect(made.filter(Boolean)).toHaveLength(1);
    expect(await count("u1")).toBe(2);
    await expect(views.create(view("b1", "u2"), 2)).resolves.toBe(true);
    await expect(views.create(view("s1", null), 2)).resolves.toBe(true);

    // Sharing views at once: only as many as the shared group has room for.
    const moved = await Promise.all(
      ["a1", "b1"].map(async (id) => {
        const { name, layout, state } = view(id, null);
        return views.update(id, { name, layout, state, ownerUserId: null, position: 2, updatedAt: later }, 2);
      }),
    );
    expect(moved.filter(Boolean)).toHaveLength(1);
    expect(await count(null)).toBe(2);
    // A change that does not move a view is not counted.
    await expect(
      views.update("s1", {
        name: "Renamed",
        layout: "list",
        state: view("s1", null).state,
        ownerUserId: null,
        position: 1,
        updatedAt: later,
      }),
    ).resolves.toBe(true);
  });

  it("writes a task template to its columns and reads it back with its category's name", async () => {
    const templates = createTaskTemplateRepository(db.env);
    const template: TaskTemplate = {
      id: "tpl1",
      projectId: "p1",
      name: "Bug",
      title: "Bug: ",
      description: "Steps",
      priority: "high",
      categoryId: "c1",
      tags: ["bug"],
      position: 1,
      createdByUserId: "u1",
      createdAt: now,
      updatedAt: now,
    };
    await templates.create(template, 100);
    expect(await db.get("SELECT category_id, tags_json, priority FROM task_templates WHERE id = 'tpl1'")).toEqual({
      category_id: "c1",
      tags_json: '["bug"]',
      priority: "high",
    });
    const [read] = await templates.list("p1");
    expect(read).toEqual({ ...template, categoryName: "Bug" });
    expect(typeof read?.position).toBe("number");
    await templates.update(
      "tpl1",
      { name: "Bug 2", title: "", description: "", priority: null, categoryId: null, tags: [] },
      later,
    );
    expect(await templates.list("p1")).toEqual([
      {
        ...template,
        name: "Bug 2",
        title: "",
        description: "",
        priority: null,
        categoryId: null,
        categoryName: null,
        tags: [],
        updatedAt: later,
      },
    ]);
  });

  it("creates a template only while the project holds fewer than the limit it is given, counting in the write", async () => {
    const templates = createTaskTemplateRepository(db.env);
    const template = (id: string): TaskTemplate => ({
      id,
      projectId: "p1",
      name: id,
      title: "",
      description: "",
      priority: null,
      categoryId: null,
      tags: [],
      position: 1,
      createdByUserId: "u1",
      createdAt: now,
      updatedAt: now,
    });
    await expect(templates.create(template("tpl1"), 2)).resolves.toBe(true);
    const results = await Promise.all(["tpl2", "tpl3", "tpl4"].map((id) => templates.create(template(id), 2)));
    expect(results.filter(Boolean)).toHaveLength(1);
    expect(await db.get("SELECT COUNT(*) AS n FROM task_templates WHERE project_id = 'p1'")).toEqual({ n: 2 });
  });

  it("writes a recurrence and its runs to their columns and reads them back, flags as booleans", async () => {
    await db.exec(
      `INSERT INTO task_templates (id, project_id, name, created_at, updated_at) VALUES ('tpl1', 'p1', 'Daily', '${now}', '${now}')`,
    );
    const recurrences = createRecurrenceRepository(db.env);
    const recurrence: Recurrence = {
      id: "r1",
      projectId: "p1",
      templateId: "tpl1",
      assigneeUserId: "u1",
      milestoneId: null,
      rule: { version: 1, freq: "weekly", interval: 1, weekdays: [1, 3] },
      timezone: "Asia/Tokyo",
      startsOn: "2026-06-01",
      endsOn: null,
      dueOffsetDays: 2,
      startOnOccurrence: true,
      skipIfOpen: false,
      nextRunAt: later,
      pausedAt: null,
      pausedReason: null,
      createdByUserId: "u1",
      createdAt: now,
      updatedAt: now,
    };
    await recurrences.create(recurrence);
    expect(
      await db.get(
        "SELECT rule_json, start_on_occurrence, skip_if_open, due_offset_days FROM task_recurrences WHERE id = 'r1'",
      ),
    ).toEqual({
      rule_json: '{"version":1,"freq":"weekly","interval":1,"weekdays":[1,3]}',
      start_on_occurrence: 1,
      skip_if_open: 0,
      due_offset_days: 2,
    });
    const read = await recurrences.findById("r1");
    expect(read).toEqual({ ...recurrence, templateName: "Daily" });
    await recurrences.update("r1", { skipIfOpen: true, dueOffsetDays: 0, endsOn: "2026-12-31" }, later);
    expect(await recurrences.findById("r1")).toMatchObject({
      skipIfOpen: true,
      startOnOccurrence: true,
      dueOffsetDays: 0,
      endsOn: "2026-12-31",
      updatedAt: later,
    });

    const started = await recurrences.startRun({ id: "run1", recurrenceId: "r1", occurrenceDate: "2026-06-03", now });
    expect(started).toEqual({
      started: true,
      run: {
        id: "run1",
        recurrenceId: "r1",
        occurrenceDate: "2026-06-03",
        status: "running",
        taskId: null,
        attempts: 1,
        error: null,
        createdAt: now,
        updatedAt: now,
      },
    });
    await recurrences.finishRun("run1", "created", { taskId: "t1" }, later);
    const [listed] = await recurrences.list("p1");
    expect(listed?.lastRun).toMatchObject({ status: "created", taskId: "t1", attempts: 1 });
    expect(await recurrences.findByTask("t1")).toEqual({
      id: "r1",
      templateName: "Daily",
      occurrenceDate: "2026-06-03",
    });
  });

  it("writes an API token to its columns and reads it back, its projects as a list", async () => {
    const tokens = createApiTokenRepository(db.env);
    const token: ApiToken = {
      id: "tok1",
      workspaceId: "w1",
      userId: "u1",
      name: "agent",
      tokenPrefix: "pft_abcdefgh",
      accessLevel: "read",
      purpose: "general",
      projectIds: ["p1"],
      expiresAt: later,
      revokedAt: null,
      lastUsedAt: null,
      createdAt: now,
    };
    await tokens.create({ ...token, tokenHash: "hash" });
    expect(
      await db.get("SELECT token_hash, project_ids_json, access_level, token_prefix FROM api_tokens WHERE id = 'tok1'"),
    ).toEqual({ token_hash: "hash", project_ids_json: '["p1"]', access_level: "read", token_prefix: "pft_abcdefgh" });
    expect(await tokens.findById("tok1")).toEqual(token);
    expect(await tokens.findByHash("hash")).toEqual(token);
    await tokens.revoke("tok1", later);
    expect(await tokens.listByWorkspace("w1", "u1")).toEqual([{ ...token, revokedAt: later }]);
  });

  it("writes an automation rule to its columns in the saved JSON format and lists its runs", async () => {
    const automations = createAutomationRepository(db.env);
    const rule: AutomationRule = {
      id: "ar1",
      projectId: "p1",
      name: "Done",
      enabled: true,
      trigger: { type: "task.status_changed", to: "done" },
      conditions: [{ field: "assignee_user_id", op: "empty" }],
      actions: [{ type: "assign", userId: "u1" }],
      cascade: false,
    };
    await automations.insertRule(rule, "u1", now);
    expect(
      await db.get(
        "SELECT project_id, enabled, trigger_json, conditions_json, actions_json, cascades FROM automation_rules WHERE id = 'ar1'",
      ),
    ).toEqual({
      project_id: "p1",
      enabled: 1,
      trigger_json: '{"type":"task.status_changed","to":"done"}',
      conditions_json: '[{"field":"assignee_user_id","op":"empty"}]',
      actions_json: '[{"type":"assign","userId":"u1"}]',
      cascades: 0,
    });
    expect(await automations.listRules("p1")).toEqual([rule]);
    await db.exec(`INSERT INTO automation_runs (id, rule_id, project_id, task_id, trigger_key, status, attempts, started_at)
      VALUES ('run1', 'ar1', 'p1', 't1', 'k1', 'succeeded', 2, '${stored}')`);
    expect(await automations.listRuns("p1", 10)).toEqual([
      {
        id: "run1",
        ruleId: "ar1",
        ruleName: "Done",
        taskId: "t1",
        triggerKey: "k1",
        status: "succeeded",
        attempts: 2,
        error: null,
        startedAt: stored,
        finishedAt: null,
      },
    ]);
  });

  it("writes webhook endpoints, events and notification channels to their columns and reads them back", async () => {
    const endpoints = createWebhookEndpointStore(db.env);
    const endpoint: WebhookEndpoint = {
      id: "we1",
      projectId: "p1",
      name: "Intake",
      secretHash: "hash",
      mappingJson: '{"source":"form","defaultPriority":"medium"}',
      enabled: true,
      createdAt: now,
      updatedAt: now,
    };
    await endpoints.create(endpoint);
    expect(await db.get("SELECT enabled, secret_hash, mapping_json FROM webhook_endpoints WHERE id = 'we1'")).toEqual({
      enabled: 1,
      secret_hash: "hash",
      mapping_json: endpoint.mappingJson,
    });
    const [listed] = await endpoints.listByProject("p1");
    expect(listed).toMatchObject({ ...endpoint, createdAt: expect.any(String), updatedAt: expect.any(String) });
    expect(listed?.enabled).toBe(true);

    const events = createWebhookEventRepository(db.env);
    await events.insertOnce({
      id: "ev1",
      source: "generic_webhook",
      scope: "we1",
      externalId: null,
      projectId: "p1",
      endpointId: "we1",
      eventType: "generic.task_create",
      payload: "{}",
      status: "processing",
      receivedAt: now,
    });
    await events.transition("ev1", finishWebhookEvent({ status: "processed", taskId: "t1" }, later));
    expect(await events.find("ev1")).toEqual({
      id: "ev1",
      projectId: "p1",
      source: "generic_webhook",
      scope: "we1",
      eventType: "generic.task_create",
      payloadJson: "{}",
      status: "processed",
      error: null,
      taskId: "t1",
      createdAt: stored,
      processedAt: "2026-06-02 00:00:00",
    });
    expect(await events.listByProject("p1", null, 10)).toEqual([
      {
        id: "ev1",
        source: "generic_webhook",
        eventType: "generic.task_create",
        status: "processed",
        error: null,
        taskId: "t1",
        createdAt: stored,
        processedAt: "2026-06-02 00:00:00",
      },
    ]);

    const notifications = createNotificationRepository(db.env);
    const channel: NotificationChannel = {
      id: "nc1",
      projectId: "p1",
      name: "Slack",
      channelType: "slack",
      targetUrl: "https://hooks.example.com/x",
      enabled: false,
      createdAt: now,
      updatedAt: now,
    };
    await notifications.createChannel(channel);
    expect(
      await db.get("SELECT enabled, channel_type, target_url FROM notification_channels WHERE id = 'nc1'"),
    ).toEqual({
      enabled: 0,
      channel_type: "slack",
      target_url: "https://hooks.example.com/x",
    });
    expect(await notifications.listChannels("p1")).toEqual([{ ...channel, createdAt: stored, updatedAt: stored }]);
    const notification: Notification = {
      id: "n1",
      projectId: "p1",
      title: "Hi",
      body: "There",
      source: "api",
      readAt: null,
      createdAt: now,
    };
    await notifications.createNotification(notification);
    expect(await notifications.listNotifications("p1", 10, null)).toEqual([{ ...notification, createdAt: stored }]);
  });

  it("reads linked GitHub repositories, installed plugins and the audit log's page as entities", async () => {
    const github = createGitHubRepositoryStore(db.env);
    const integration = await github.ensureIntegration("w1", "gi_1");
    expect(
      await github.upsertRepository(
        {
          id: "gr1",
          githubIntegrationId: integration,
          projectId: "p1",
          owner: "octo",
          name: "repo",
          repositoryUrl: "https://github.com/octo/repo",
          createdAt: now,
          updatedAt: now,
        },
        "w1",
      ),
    ).toBe(true);
    expect(await github.listRepositories("w1")).toEqual([
      {
        id: "gr1",
        githubIntegrationId: integration,
        projectId: "p1",
        owner: "octo",
        name: "repo",
        repositoryUrl: "https://github.com/octo/repo",
        createdAt: stored,
        updatedAt: stored,
      },
    ]);

    const plugins = createPluginRepository(db.env);
    const installed = await plugins.install({
      workspaceId: "w1",
      pluginId: "demo",
      version: "1.0.0",
      enabled: true,
      approvedCapabilities: ["storage:kv"],
      settings: { mode: "x" },
      now: "2026-06-12T00:00:00.000Z",
    });
    expect(installed).toMatchObject({
      workspaceId: "w1",
      pluginId: "demo",
      version: "1.0.0",
      enabled: true,
      capabilitiesJson: '["storage:kv"]',
      settingsJson: '{"mode":"x"}',
      // The time the use case read from its clock, not the repository's own.
      installedAt: "2026-06-12 00:00:00",
      updatedAt: "2026-06-12 00:00:00",
    });
    // Disabling stores the use case's clock time too, and leaves when it was installed.
    expect(await plugins.setEnabled("w1", "demo", false, "2026-06-13T08:30:00.000Z")).toMatchObject({
      enabled: false,
      installedAt: "2026-06-12 00:00:00",
      updatedAt: "2026-06-13 08:30:00",
    });
    expect(
      await db.get("SELECT enabled, installed_at, updated_at FROM installed_plugins WHERE plugin_id = 'demo'"),
    ).toEqual({ enabled: 0, installed_at: "2026-06-12 00:00:00", updated_at: "2026-06-13 08:30:00" });

    await createAuditLog(db.env, { now: () => now }).record({
      workspaceId: "w1",
      projectId: "p1",
      actorUserId: "u1",
      actorType: "user",
      source: "ui",
      operationId: "op1",
      action: "task.update",
      targetType: "task",
      targetId: "t1",
      outcome: "success",
      metadata: { a: 1 },
    });
    const [record] = await createAuditLogReaderRepository(db.env).list({
      workspaceId: "w1",
      source: null,
      before: null,
      limit: 10,
    });
    expect(record).toMatchObject({
      projectId: "p1",
      actorUserId: "u1",
      actorName: "Uma",
      actorType: "user",
      operationId: "op1",
      targetType: "task",
      targetId: "t1",
      tokenId: null,
      toolName: null,
      metadataJson: '{"a":1}',
    });
  });
});

describe("the remaining aggregates' presenters", () => {
  it("give an automation rule and a run with the keys clients have always read", () => {
    const row = {
      id: "ar1",
      project_id: "p1",
      name: "Done",
      enabled: 1,
      trigger_json: '{"type":"task.created"}',
      conditions_json: "[]",
      actions_json: '[{"type":"set_priority","priority":"high"}]',
      cascades: "1",
    };
    const rule = automationRuleFromRow(row);
    expect(rule).toMatchObject({ projectId: "p1", enabled: true, cascade: true });
    expect(presentAutomationRule(rule as AutomationRule)).toEqual({
      id: "ar1",
      project_id: "p1",
      name: "Done",
      enabled: true,
      trigger: { type: "task.created" },
      conditions: [],
      actions: [{ type: "set_priority", priority: "high" }],
      cascade: true,
    });
    expect(automationRuleFromRow({ ...row, trigger_json: "{" })).toBeNull();
    expect(
      Object.keys(
        presentAutomationRun({
          id: "r",
          ruleId: "ar1",
          ruleName: "Done",
          taskId: null,
          triggerKey: "k",
          status: "succeeded",
          attempts: 1,
          error: null,
          startedAt: now,
          finishedAt: null,
        }),
      ),
    ).toEqual([
      "id",
      "rule_id",
      "rule_name",
      "task_id",
      "trigger_key",
      "status",
      "attempts",
      "error",
      "started_at",
      "finished_at",
    ]);
  });

  it("give endpoints and channels their 0/1 `enabled`, as before", () => {
    const row = {
      id: "we1",
      project_id: "p1",
      name: "Intake",
      secret_hash: "stored",
      mapping_json: null,
      enabled: "1",
      created_at: stored,
      updated_at: stored,
    };
    expect(webhookEndpointRecordFromRow(row)).toEqual({
      id: "we1",
      projectId: "p1",
      name: "Intake",
      secretHash: "stored",
      mappingJson: null,
      enabled: true,
    });
    // The hash of the endpoint's secret never leaves the server, not even as a placeholder.
    const { secret_hash: _secret, ...shown } = row;
    expect(presentWebhookEndpoint(webhookEndpointFromRow(row))).toEqual({ ...shown, enabled: 1 });
    expect(
      presentWebhookEndpoint({ ...webhookEndpointFromRow(row), token: "pfl_x", endpointUrl: "https://pf.test/x" }),
    ).toMatchObject({ token: "pfl_x", endpoint_url: "https://pf.test/x" });
    const channel = {
      id: "nc1",
      project_id: "p1",
      name: "Slack",
      channel_type: "slack" as const,
      target_url: "https://hooks.example.com/…",
      enabled: 0 as const,
      created_at: stored,
      updated_at: stored,
    };
    expect(
      presentNotificationChannel({
        id: "nc1",
        projectId: "p1",
        name: "Slack",
        channelType: "slack",
        targetUrl: "https://hooks.example.com/…",
        enabled: false,
        createdAt: stored,
        updatedAt: stored,
      }),
    ).toEqual(channel);
    expect(
      presentNotifications([
        { id: "n1", projectId: "p1", title: "t", body: "b", source: "api", readAt: null, createdAt: stored },
      ]),
    ).toEqual([
      { id: "n1", project_id: "p1", title: "t", body: "b", source: "api", read_at: null, created_at: stored },
    ]);
    expect(
      presentWebhookEventSummaries([
        {
          id: "e",
          source: "s",
          eventType: "x",
          status: "processed",
          error: null,
          taskId: null,
          createdAt: stored,
          processedAt: null,
        },
      ]),
    ).toEqual([
      {
        id: "e",
        source: "s",
        event_type: "x",
        status: "processed",
        error: null,
        task_id: null,
        created_at: stored,
        processed_at: null,
      },
    ]);
    expect(
      Object.keys(
        presentGitHubEventSummaries([
          {
            id: "e",
            projectId: "p1",
            source: "github",
            eventType: "x",
            status: "processed",
            createdAt: stored,
            processedAt: null,
          },
        ])[0] as object,
      ),
    ).toEqual(["id", "project_id", "source", "event_type", "status", "created_at", "processed_at"]);
  });

  it("give recurrences, templates, views, tokens, repositories, plugins and audit entries their row's keys", () => {
    const recurrenceRow = {
      id: "r1",
      project_id: "p1",
      template_id: "tpl1",
      template_name: "Daily",
      assignee_user_id: null,
      milestone_id: null,
      rule_json: '{"version":1,"freq":"daily","interval":1}',
      timezone: "UTC",
      starts_on: "2026-06-01",
      ends_on: null,
      due_offset_days: "0",
      start_on_occurrence: true,
      skip_if_open: "0",
      next_run_at: later,
      paused_at: null,
      paused_reason: null,
      created_by_user_id: null,
      created_at: stored,
      updated_at: stored,
    };
    const recurrence = recurrenceFromRow(recurrenceRow);
    expect(recurrence).toMatchObject({ dueOffsetDays: 0, startOnOccurrence: true, skipIfOpen: false });
    const { rule_json: _rule, ...rest } = recurrenceRow;
    const json = presentRecurrence({ ...recurrence, lastRun: null });
    expect(json).toEqual({
      ...rest,
      rule: { version: 1, freq: "daily", interval: 1 },
      due_offset_days: 0,
      start_on_occurrence: true,
      skip_if_open: false,
      last_run: null,
    });
    expect(Object.keys(presentRecurrence(recurrence))).not.toContain("last_run");
    expect(
      Object.keys(
        presentRecurrenceRun({
          id: "x",
          recurrenceId: "r1",
          occurrenceDate: "2026-06-01",
          status: "created",
          taskId: null,
          attempts: 1,
          error: null,
          createdAt: stored,
          updatedAt: stored,
        }),
      ).sort(),
    ).toEqual(
      [
        "id",
        "recurrence_id",
        "occurrence_date",
        "status",
        "task_id",
        "attempts",
        "error",
        "created_at",
        "updated_at",
      ].sort(),
    );
    expect(presentTaskRecurrenceOrigin(null)).toBeNull();
    expect(presentTaskRecurrenceOrigin({ id: "r1", templateName: null, occurrenceDate: "2026-06-01" })).toEqual({
      id: "r1",
      template_name: null,
      occurrence_date: "2026-06-01",
    });

    const template: TaskTemplate = {
      id: "tpl1",
      projectId: "p1",
      name: "Bug",
      title: "",
      description: "",
      priority: null,
      categoryId: null,
      tags: [],
      position: 1,
      createdByUserId: null,
      createdAt: stored,
      updatedAt: stored,
    };
    expect(Object.keys(presentTaskTemplate(template))).not.toContain("category_name");
    expect(presentTaskTemplate({ ...template, categoryName: null })).toMatchObject({
      project_id: "p1",
      category_id: null,
      category_name: null,
      created_by_user_id: null,
    });
    expect(
      Object.keys(
        presentSavedView({
          id: "v",
          projectId: "p1",
          ownerUserId: null,
          name: "n",
          layout: "list",
          state: { version: 1, params: {} },
          position: 1,
          createdByUserId: null,
          createdAt: stored,
          updatedAt: stored,
        }),
      ),
    ).toEqual([
      "id",
      "project_id",
      "owner_user_id",
      "name",
      "layout",
      "state",
      "position",
      "created_by_user_id",
      "created_at",
      "updated_at",
    ]);
    expect(
      Object.keys(
        presentApiToken({
          id: "t",
          workspaceId: "w1",
          userId: "u1",
          name: "n",
          tokenPrefix: "pft_x",
          accessLevel: "write",
          purpose: "general",
          projectIds: null,
          expiresAt: later,
          revokedAt: null,
          lastUsedAt: null,
          createdAt: now,
        }),
      ),
    ).toEqual([
      "id",
      "workspace_id",
      "user_id",
      "name",
      "token_prefix",
      "access_level",
      "purpose",
      "project_ids",
      "expires_at",
      "revoked_at",
      "last_used_at",
      "created_at",
    ]);
    const repository = {
      id: "gh_repo_1",
      githubIntegrationId: "gh_int_1",
      projectId: "p1",
      owner: "example",
      name: "projectflare",
      repositoryUrl: "https://github.com/example/projectflare",
      createdAt: now,
      updatedAt: now,
    };
    expect(Object.keys(presentGitHubRepository(repository))).toEqual([
      "id",
      "github_integration_id",
      "project_id",
      "owner",
      "name",
      "repository_url",
      "created_at",
      "updated_at",
    ]);
    expect(
      presentInstalledPlugin({
        workspaceId: "w1",
        pluginId: "demo",
        version: "1",
        enabled: true,
        capabilitiesJson: "[]",
        settingsJson: null,
        installedAt: stored,
        updatedAt: stored,
      }),
    ).toEqual({
      workspace_id: "w1",
      plugin_id: "demo",
      version: "1",
      enabled: 1,
      capabilities_json: "[]",
      settings_json: null,
      installed_at: stored,
      updated_at: stored,
    });
    expect(
      Object.keys(
        presentAuditLogRecords([
          {
            id: "a",
            projectId: null,
            actorUserId: null,
            actorName: null,
            actorType: "system",
            tokenId: null,
            source: "ui",
            operationId: null,
            action: "x",
            targetType: "task",
            targetId: null,
            toolName: null,
            outcome: "success",
            metadataJson: null,
            createdAt: stored,
          },
        ])[0] as object,
      ),
    ).toEqual([
      "id",
      "project_id",
      "actor_user_id",
      "actor_name",
      "actor_type",
      "token_id",
      "source",
      "operation_id",
      "action",
      "target_type",
      "target_id",
      "tool_name",
      "outcome",
      "metadata_json",
      "created_at",
    ]);
  });
});
