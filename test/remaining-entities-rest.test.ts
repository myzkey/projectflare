import { writeFileSync } from "node:fs";
import { beforeEach, describe, expect, it } from "vitest";
import worker from "../packages/cloudflare/src";
import type { Env } from "../packages/cloudflare/src/infrastructure/cloudflare/env";
import { createTestDatabase, type TestDatabase, testDialects } from "./support/databases";

/**
 * A JSON value's shape: each key (sorted) with its value's type, all the way down; an array gives the distinct shapes
 * of its items (sorted, so the order rows are read in does not matter).
 */
function shape(value: unknown): unknown {
  if (Array.isArray(value)) {
    return [...new Set(value.map((item) => JSON.stringify(shape(item))))].sort().map((item) => JSON.parse(item));
  }
  if (value === null) return "null";
  if (typeof value !== "object") return typeof value;
  return Object.fromEntries(
    Object.keys(value as object)
      .sort()
      .map((key) => [key, shape((value as Record<string, unknown>)[key])]),
  );
}

const owner = { "CF-Access-Authenticated-User-Email": "owner@example.com" };

async function call(env: Env, method: string, path: string, body?: unknown, headers: Record<string, string> = owner) {
  const response = await worker.fetch(
    new Request(`http://pf.test${path}`, {
      method,
      headers: { ...headers, ...(body ? { "content-type": "application/json" } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    }),
    env,
  );
  return { status: response.status, body: (await response.json().catch(() => null)) as any };
}

describe.each(testDialects)(
  "REST answers of automations, integrations, tokens, views, templates and recurrences on %s",
  (dialect) => {
    let env: Env;
    let db: TestDatabase;
    const api = (method: string, path: string, body?: unknown, headers?: Record<string, string>) =>
      call(env, method, path, body, headers);

    beforeEach(async () => {
      db = await createTestDatabase(dialect);
      env = db.env;
      if ((await api("GET", "/api/me")).status !== 200) throw new Error("sign-in failed");
      await db.exec(`
    INSERT INTO projects (id, workspace_id, name, slug, key, last_task_number) VALUES ('prj_a', 'ws_demo', 'A', 'a', 'A', 1);
    INSERT INTO task_statuses (id, project_id, name, color, position, is_done, is_archived) VALUES
      ('todo', 'prj_a', 'Todo', '#64748b', 1, 0, 0), ('done', 'prj_a', 'Done', '#16a34a', 2, 1, 0);
    INSERT INTO task_categories (id, project_id, name, color) VALUES ('cat_a', 'prj_a', 'Bug', '#ef4444');
    INSERT INTO tasks (id, project_id, title, status, number) VALUES ('tsk_a', 'prj_a', 'A', 'todo', 1);
    INSERT INTO webhook_events (id, project_id, source, event_type, payload_json, status, scope, processed_at)
      VALUES ('evt_gh', 'prj_a', 'github', 'issues', '{"action":"opened"}', 'processed', '', '2026-01-01 00:00:00');
  `);
    });

    it("keeps every answer's keys and value types as they were", async () => {
      const out: Record<string, unknown> = {};
      const record = (name: string, response: { status: number; body: unknown }) => {
        out[name] = { status: response.status, shape: shape(response.body) };
        return response.body as any;
      };
      const ruleBody = (name: string) => ({
        name,
        trigger: { type: "task.status_changed", to: "done" },
        conditions: [{ field: "priority", op: "neq", value: "low" }],
        actions: [{ type: "notify", title: "Done: {{task.title}}", body: "" }],
      });
      const rule = record("POST automations", await api("POST", "/api/projects/prj_a/automations", ruleBody("Tell")));
      record("PATCH automations", await api("PATCH", `/api/projects/prj_a/automations/${rule.id}`, ruleBody("Tell 2")));
      record("GET automations", await api("GET", "/api/projects/prj_a/automations"));
      await api("PATCH", "/api/tasks/tsk_a", { status: "done" });
      record("GET automation-runs", await api("GET", "/api/projects/prj_a/automation-runs"));

      const endpoint = record(
        "POST webhook-endpoints",
        await api("POST", "/api/projects/prj_a/webhook-endpoints", { name: "Intake" }),
      );
      record("GET webhook-endpoints", await api("GET", "/api/projects/prj_a/webhook-endpoints"));
      record(
        "POST generic webhook",
        await api(
          "POST",
          `/api/webhooks/generic/${endpoint.id}`,
          { title: "From hook" },
          { authorization: `Bearer ${endpoint.token}` },
        ),
      );
      record("GET webhook-events", await api("GET", "/api/projects/prj_a/webhook-events"));
      record("GET github/events", await api("GET", "/api/projects/prj_a/github/events"));
      record(
        "POST notification-channels",
        await api("POST", "/api/projects/prj_a/notification-channels", {
          name: "Slack",
          channelType: "slack",
          targetUrl: "https://hooks.example.com/services/T/B/x",
        }),
      );
      record("GET notification-channels", await api("GET", "/api/projects/prj_a/notification-channels"));
      record("GET notifications", await api("GET", "/api/projects/prj_a/notifications"));

      record(
        "POST api-tokens",
        await api("POST", "/api/workspaces/ws_demo/api-tokens", {
          name: "agent",
          accessLevel: "read",
          projectIds: ["prj_a"],
        }),
      );
      record("GET api-tokens", await api("GET", "/api/workspaces/ws_demo/api-tokens"));

      const view = record(
        "POST views",
        await api("POST", "/api/projects/prj_a/views", {
          name: "Mine",
          layout: "list",
          state: { version: 1, params: { filter: "open" } },
        }),
      );
      record("PATCH views", await api("PATCH", `/api/projects/prj_a/views/${view.id}`, { name: "Mine 2" }));
      record(
        "POST shared views",
        await api("POST", "/api/projects/prj_a/views", {
          name: "Team",
          layout: "board",
          state: { version: 1, params: {} },
          shared: true,
        }),
      );
      record("GET views", await api("GET", "/api/projects/prj_a/views"));
      record("PUT views/order", await api("PUT", "/api/projects/prj_a/views/order", { shared: false, ids: [view.id] }));

      const template = record(
        "POST task-templates",
        await api("POST", "/api/projects/prj_a/task-templates", {
          name: "Bug",
          categoryId: "cat_a",
          priority: "high",
          tags: ["x"],
        }),
      );
      record(
        "PATCH task-templates",
        await api("PATCH", `/api/projects/prj_a/task-templates/${template.id}`, { name: "Bug 2" }),
      );
      record("GET task-templates", await api("GET", "/api/projects/prj_a/task-templates"));
      record(
        "PUT task-templates/order",
        await api("PUT", "/api/projects/prj_a/task-templates/order", { ids: [template.id] }),
      );

      const recurrence = record(
        "POST recurrences",
        await api("POST", "/api/projects/prj_a/recurrences", {
          templateId: template.id,
          rule: { freq: "weekly", weekdays: [1] },
          timezone: "Asia/Tokyo",
          startsOn: "2026-01-01",
          endsOn: "2027-01-01",
          dueOffsetDays: 2,
        }),
      );
      record(
        "PATCH recurrences",
        await api("PATCH", `/api/projects/prj_a/recurrences/${recurrence.id}`, { dueOffsetDays: 3 }),
      );
      record("POST recurrences pause", await api("POST", `/api/projects/prj_a/recurrences/${recurrence.id}/pause`));
      record("POST recurrences resume", await api("POST", `/api/projects/prj_a/recurrences/${recurrence.id}/resume`));
      await db.exec(`
    INSERT INTO task_recurrence_runs (id, recurrence_id, occurrence_date, status, task_id, attempts, error, created_at, updated_at)
      VALUES ('rr_1', '${recurrence.id}', '2026-01-05', 'created', 'tsk_a', 1, NULL, '2026-01-05 00:00:00', '2026-01-05 00:00:00');
    `);
      record("GET recurrences", await api("GET", "/api/projects/prj_a/recurrences"));
      record("GET recurrence runs", await api("GET", `/api/projects/prj_a/recurrences/${recurrence.id}/runs`));
      record("GET task recurrence", await api("GET", "/api/tasks/tsk_a/recurrence"));

      record(
        "POST github/repositories",
        await api("POST", "/api/workspaces/ws_demo/github/repositories", {
          owner: "octo",
          name: "repo",
          projectId: "prj_a",
        }),
      );
      record("GET github/repositories", await api("GET", "/api/workspaces/ws_demo/github/repositories"));
      record("GET plugins catalog", await api("GET", "/api/plugins/catalog"));
      record(
        "POST announcements",
        await api("POST", "/api/workspaces/ws_demo/announcements", { title: "Hi", body: "There" }),
      );
      record("GET announcements", await api("GET", "/api/workspaces/ws_demo/announcements"));
      record("GET audit-logs", await api("GET", "/api/workspaces/ws_demo/audit-logs"));
      record("GET system/instance", await api("GET", "/api/system/instance"));

      if (process.env.DUMP_TAG) {
        writeFileSync(
          `/private/tmp/claude-501/s/477905412466/scratchpad/dump-${process.env.DUMP_TAG}-${dialect}.json`,
          JSON.stringify(out, null, 1),
        );
      }
      expect(out).toEqual(expected);
    });
  },
);

/** What the base commit answered (identical on D1 and PostgreSQL). */
const expected = {
  "POST automations": {
    status: 201,
    shape: {
      actions: [
        {
          body: "string",
          title: "string",
          type: "string",
        },
      ],
      cascade: "boolean",
      conditions: [
        {
          field: "string",
          op: "string",
          value: "string",
        },
      ],
      enabled: "boolean",
      id: "string",
      name: "string",
      projectId: "string",
      trigger: {
        to: "string",
        type: "string",
      },
    },
  },
  "PATCH automations": {
    status: 200,
    shape: {
      actions: [
        {
          body: "string",
          title: "string",
          type: "string",
        },
      ],
      cascade: "boolean",
      conditions: [
        {
          field: "string",
          op: "string",
          value: "string",
        },
      ],
      enabled: "boolean",
      id: "string",
      name: "string",
      projectId: "string",
      trigger: {
        to: "string",
        type: "string",
      },
    },
  },
  "GET automations": {
    status: 200,
    shape: [
      {
        actions: [
          {
            body: "string",
            title: "string",
            type: "string",
          },
        ],
        cascade: "boolean",
        conditions: [
          {
            field: "string",
            op: "string",
            value: "string",
          },
        ],
        enabled: "boolean",
        id: "string",
        name: "string",
        projectId: "string",
        trigger: {
          to: "string",
          type: "string",
        },
      },
    ],
  },
  "GET automation-runs": {
    status: 200,
    shape: [
      {
        attempts: "number",
        error: "null",
        finishedAt: "string",
        id: "string",
        ruleId: "string",
        ruleName: "string",
        startedAt: "string",
        status: "string",
        taskId: "string",
        triggerKey: "string",
      },
    ],
  },
  "POST webhook-endpoints": {
    status: 201,
    shape: {
      createdAt: "string",
      enabled: "number",
      endpointUrl: "string",
      id: "string",
      mappingJson: "string",
      name: "string",
      projectId: "string",
      secretHash: "string",
      token: "string",
      updatedAt: "string",
    },
  },
  "GET webhook-endpoints": {
    status: 200,
    shape: [
      {
        createdAt: "string",
        enabled: "number",
        id: "string",
        mappingJson: "string",
        name: "string",
        projectId: "string",
        secretHash: "string",
        updatedAt: "string",
      },
    ],
  },
  "POST generic webhook": {
    status: 202,
    shape: {
      accepted: "boolean",
      duplicate: "boolean",
      task: {
        assigneeName: "null",
        assigneeUserId: "null",
        backlogIssueUrl: "null",
        categoryColor: "null",
        categoryId: "null",
        categoryName: "null",
        completedAt: "null",
        createdAt: "string",
        description: "null",
        dueOn: "null",
        externalUrl: "null",
        githubIssueUrl: "null",
        id: "string",
        milestoneDueOn: "null",
        milestoneId: "null",
        milestoneName: "null",
        number: "number",
        parentTaskId: "null",
        priority: "string",
        progress: "number",
        projectId: "string",
        source: "string",
        startsOn: "null",
        status: "string",
        statusColor: "string",
        statusIsArchived: "number",
        statusIsDone: "number",
        statusName: "string",
        statusPosition: "number",
        tags: [],
        taskKey: "string",
        title: "string",
        updatedAt: "string",
        version: "number",
      },
    },
  },
  "GET webhook-events": {
    status: 200,
    shape: [
      {
        createdAt: "string",
        error: "null",
        eventType: "string",
        id: "string",
        processedAt: "string",
        source: "string",
        status: "string",
        taskId: "null",
      },
      {
        createdAt: "string",
        error: "null",
        eventType: "string",
        id: "string",
        processedAt: "string",
        source: "string",
        status: "string",
        taskId: "string",
      },
    ],
  },
  "GET github/events": {
    status: 200,
    shape: [
      {
        createdAt: "string",
        eventType: "string",
        id: "string",
        processedAt: "string",
        projectId: "string",
        source: "string",
        status: "string",
      },
    ],
  },
  "POST notification-channels": {
    status: 201,
    shape: {
      channelType: "string",
      createdAt: "string",
      enabled: "number",
      id: "string",
      name: "string",
      projectId: "string",
      targetUrl: "string",
      updatedAt: "string",
    },
  },
  "GET notification-channels": {
    status: 200,
    shape: [
      {
        channelType: "string",
        createdAt: "string",
        enabled: "number",
        id: "string",
        name: "string",
        projectId: "string",
        targetUrl: "string",
        updatedAt: "string",
      },
    ],
  },
  "GET notifications": {
    status: 200,
    shape: [
      {
        body: "string",
        createdAt: "string",
        id: "string",
        projectId: "string",
        readAt: "null",
        source: "string",
        title: "string",
      },
    ],
  },
  "POST api-tokens": {
    status: 201,
    shape: {
      apiToken: {
        accessLevel: "string",
        createdAt: "string",
        expiresAt: "string",
        id: "string",
        lastUsedAt: "null",
        name: "string",
        projectIds: ["string"],
        revokedAt: "null",
        tokenPrefix: "string",
        userId: "string",
        workspaceId: "string",
      },
      token: "string",
    },
  },
  "GET api-tokens": {
    status: 200,
    shape: [
      {
        accessLevel: "string",
        createdAt: "string",
        expiresAt: "string",
        id: "string",
        lastUsedAt: "null",
        name: "string",
        projectIds: ["string"],
        revokedAt: "null",
        tokenPrefix: "string",
        userId: "string",
        workspaceId: "string",
      },
    ],
  },
  "POST views": {
    status: 201,
    shape: {
      createdAt: "string",
      createdByUserId: "string",
      id: "string",
      layout: "string",
      name: "string",
      ownerUserId: "string",
      position: "number",
      projectId: "string",
      state: {
        params: {
          filter: "string",
        },
        version: "number",
      },
      updatedAt: "string",
    },
  },
  "PATCH views": {
    status: 200,
    shape: {
      createdAt: "string",
      createdByUserId: "string",
      id: "string",
      layout: "string",
      name: "string",
      ownerUserId: "string",
      position: "number",
      projectId: "string",
      state: {
        params: {
          filter: "string",
        },
        version: "number",
      },
      updatedAt: "string",
    },
  },
  "POST shared views": {
    status: 201,
    shape: {
      createdAt: "string",
      createdByUserId: "string",
      id: "string",
      layout: "string",
      name: "string",
      ownerUserId: "null",
      position: "number",
      projectId: "string",
      state: {
        params: {},
        version: "number",
      },
      updatedAt: "string",
    },
  },
  "GET views": {
    status: 200,
    shape: [
      {
        createdAt: "string",
        createdByUserId: "string",
        id: "string",
        layout: "string",
        name: "string",
        ownerUserId: "null",
        position: "number",
        projectId: "string",
        state: {
          params: {},
          version: "number",
        },
        updatedAt: "string",
      },
      {
        createdAt: "string",
        createdByUserId: "string",
        id: "string",
        layout: "string",
        name: "string",
        ownerUserId: "string",
        position: "number",
        projectId: "string",
        state: {
          params: {
            filter: "string",
          },
          version: "number",
        },
        updatedAt: "string",
      },
    ],
  },
  "PUT views/order": {
    status: 200,
    shape: [
      {
        createdAt: "string",
        createdByUserId: "string",
        id: "string",
        layout: "string",
        name: "string",
        ownerUserId: "null",
        position: "number",
        projectId: "string",
        state: {
          params: {},
          version: "number",
        },
        updatedAt: "string",
      },
      {
        createdAt: "string",
        createdByUserId: "string",
        id: "string",
        layout: "string",
        name: "string",
        ownerUserId: "string",
        position: "number",
        projectId: "string",
        state: {
          params: {
            filter: "string",
          },
          version: "number",
        },
        updatedAt: "string",
      },
    ],
  },
  "POST task-templates": {
    status: 201,
    shape: {
      categoryId: "string",
      categoryName: "string",
      createdAt: "string",
      createdByUserId: "string",
      description: "string",
      id: "string",
      name: "string",
      position: "number",
      priority: "string",
      projectId: "string",
      tags: ["string"],
      title: "string",
      updatedAt: "string",
    },
  },
  "PATCH task-templates": {
    status: 200,
    shape: {
      categoryId: "string",
      categoryName: "string",
      createdAt: "string",
      createdByUserId: "string",
      description: "string",
      id: "string",
      name: "string",
      position: "number",
      priority: "string",
      projectId: "string",
      tags: ["string"],
      title: "string",
      updatedAt: "string",
    },
  },
  "GET task-templates": {
    status: 200,
    shape: [
      {
        categoryId: "string",
        categoryName: "string",
        createdAt: "string",
        createdByUserId: "string",
        description: "string",
        id: "string",
        name: "string",
        position: "number",
        priority: "string",
        projectId: "string",
        tags: ["string"],
        title: "string",
        updatedAt: "string",
      },
    ],
  },
  "PUT task-templates/order": {
    status: 200,
    shape: [
      {
        categoryId: "string",
        categoryName: "string",
        createdAt: "string",
        createdByUserId: "string",
        description: "string",
        id: "string",
        name: "string",
        position: "number",
        priority: "string",
        projectId: "string",
        tags: ["string"],
        title: "string",
        updatedAt: "string",
      },
    ],
  },
  "POST recurrences": {
    status: 201,
    shape: {
      assigneeUserId: "null",
      createdAt: "string",
      createdByUserId: "string",
      dueOffsetDays: "number",
      endsOn: "string",
      id: "string",
      milestoneId: "null",
      nextRunAt: "string",
      pausedAt: "null",
      pausedReason: "null",
      projectId: "string",
      rule: {
        freq: "string",
        interval: "number",
        version: "number",
        weekdays: ["number"],
      },
      skipIfOpen: "boolean",
      startOnOccurrence: "boolean",
      startsOn: "string",
      templateId: "string",
      templateName: "string",
      timezone: "string",
      updatedAt: "string",
    },
  },
  "PATCH recurrences": {
    status: 200,
    shape: {
      assigneeUserId: "null",
      createdAt: "string",
      createdByUserId: "string",
      dueOffsetDays: "number",
      endsOn: "string",
      id: "string",
      milestoneId: "null",
      nextRunAt: "string",
      pausedAt: "null",
      pausedReason: "null",
      projectId: "string",
      rule: {
        freq: "string",
        interval: "number",
        version: "number",
        weekdays: ["number"],
      },
      skipIfOpen: "boolean",
      startOnOccurrence: "boolean",
      startsOn: "string",
      templateId: "string",
      templateName: "string",
      timezone: "string",
      updatedAt: "string",
    },
  },
  "POST recurrences pause": {
    status: 200,
    shape: {
      assigneeUserId: "null",
      createdAt: "string",
      createdByUserId: "string",
      dueOffsetDays: "number",
      endsOn: "string",
      id: "string",
      milestoneId: "null",
      nextRunAt: "string",
      pausedAt: "string",
      pausedReason: "string",
      projectId: "string",
      rule: {
        freq: "string",
        interval: "number",
        version: "number",
        weekdays: ["number"],
      },
      skipIfOpen: "boolean",
      startOnOccurrence: "boolean",
      startsOn: "string",
      templateId: "string",
      templateName: "string",
      timezone: "string",
      updatedAt: "string",
    },
  },
  "POST recurrences resume": {
    status: 200,
    shape: {
      assigneeUserId: "null",
      createdAt: "string",
      createdByUserId: "string",
      dueOffsetDays: "number",
      endsOn: "string",
      id: "string",
      milestoneId: "null",
      nextRunAt: "string",
      pausedAt: "null",
      pausedReason: "null",
      projectId: "string",
      rule: {
        freq: "string",
        interval: "number",
        version: "number",
        weekdays: ["number"],
      },
      skipIfOpen: "boolean",
      startOnOccurrence: "boolean",
      startsOn: "string",
      templateId: "string",
      templateName: "string",
      timezone: "string",
      updatedAt: "string",
    },
  },
  "GET recurrences": {
    status: 200,
    shape: [
      {
        assigneeUserId: "null",
        createdAt: "string",
        createdByUserId: "string",
        dueOffsetDays: "number",
        endsOn: "string",
        id: "string",
        lastRun: {
          attempts: "number",
          createdAt: "string",
          error: "null",
          id: "string",
          occurrenceDate: "string",
          recurrenceId: "string",
          status: "string",
          taskId: "string",
          updatedAt: "string",
        },
        milestoneId: "null",
        nextRunAt: "string",
        pausedAt: "null",
        pausedReason: "null",
        projectId: "string",
        rule: {
          freq: "string",
          interval: "number",
          version: "number",
          weekdays: ["number"],
        },
        skipIfOpen: "boolean",
        startOnOccurrence: "boolean",
        startsOn: "string",
        templateId: "string",
        templateName: "string",
        timezone: "string",
        updatedAt: "string",
      },
    ],
  },
  "GET recurrence runs": {
    status: 200,
    shape: [
      {
        attempts: "number",
        createdAt: "string",
        error: "null",
        id: "string",
        occurrenceDate: "string",
        recurrenceId: "string",
        status: "string",
        taskId: "string",
        updatedAt: "string",
      },
    ],
  },
  "GET task recurrence": {
    status: 200,
    shape: {
      id: "string",
      occurrenceDate: "string",
      templateName: "string",
    },
  },
  "POST github/repositories": {
    status: 201,
    shape: {
      createdAt: "string",
      githubIntegrationId: "string",
      id: "string",
      name: "string",
      owner: "string",
      projectId: "string",
      repositoryUrl: "string",
      updatedAt: "string",
    },
  },
  "GET github/repositories": {
    status: 200,
    shape: [
      {
        createdAt: "string",
        githubIntegrationId: "string",
        id: "string",
        name: "string",
        owner: "string",
        projectId: "string",
        repositoryUrl: "string",
        updatedAt: "string",
      },
    ],
  },
  "GET plugins catalog": {
    status: 200,
    shape: [
      {
        author: "string",
        capabilities: ["string"],
        description: "string",
        entrypoint: "string",
        hooks: ["string"],
        id: "string",
        name: "string",
        routes: [
          {
            description: "string",
            method: "string",
            name: "string",
          },
        ],
        storage: [
          {
            indexes: ["string"],
            name: "string",
          },
        ],
        version: "string",
      },
      {
        author: "string",
        capabilities: ["string"],
        description: "string",
        entrypoint: "string",
        hooks: ["string"],
        id: "string",
        name: "string",
        storage: [
          {
            indexes: ["string"],
            name: "string",
          },
        ],
        version: "string",
      },
    ],
  },
  "POST announcements": {
    status: 201,
    shape: {
      items: [
        {
          authorName: "string",
          body: "string",
          createdAt: "string",
          id: "string",
          kind: "string",
          read: "boolean",
          title: "string",
          url: "null",
        },
      ],
      unreadCount: "number",
    },
  },
  "GET announcements": {
    status: 200,
    shape: {
      items: [
        {
          authorName: "string",
          body: "string",
          createdAt: "string",
          id: "string",
          kind: "string",
          read: "boolean",
          title: "string",
          url: "null",
        },
      ],
      unreadCount: "number",
    },
  },
  "GET audit-logs": {
    status: 200,
    shape: [
      {
        action: "string",
        actorName: "string",
        actorType: "string",
        actorUserId: "string",
        createdAt: "string",
        id: "string",
        metadataJson: "string",
        operationId: "string",
        outcome: "string",
        projectId: "null",
        source: "string",
        targetId: "string",
        targetType: "string",
        tokenId: "null",
        toolName: "null",
      },
      {
        action: "string",
        actorName: "string",
        actorType: "string",
        actorUserId: "string",
        createdAt: "string",
        id: "string",
        metadataJson: "string",
        operationId: "string",
        outcome: "string",
        projectId: "string",
        source: "string",
        targetId: "string",
        targetType: "string",
        tokenId: "null",
        toolName: "null",
      },
    ],
  },
  "GET system/instance": {
    status: 200,
    shape: {
      limits: {},
      state: "string",
      stateReason: "null",
    },
  },
};
