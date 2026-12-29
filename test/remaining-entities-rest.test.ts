import { beforeEach, describe, expect, it } from "vitest";
import type { Env } from "../packages/cloudflare/src/infrastructure/cloudflare/env";
import { createTestDatabase, type TestDatabase, testDialects } from "./support/databases";
import { callApi, signIn } from "./support/api";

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

/**
 * Each answer's status and shape, by request, for one aggregate. The shapes are what the base commit answered,
 * identical on D1 and PostgreSQL: both compare with the same file in __snapshots__/remaining-entities-rest/.
 */
function answers() {
  const out: Record<string, unknown> = {};
  return {
    record(name: string, response: { status: number; body: unknown }) {
      out[name] = { status: response.status, shape: shape(response.body) };
      return response.body as any;
    },
    /** The answers so far, as the JSON file they are compared with. */
    text: () => `${JSON.stringify(out, null, 2)}\n`,
  };
}

describe.each(testDialects)("REST answers keep their keys and value types on %s", (dialect) => {
  let env: Env;
  let db: TestDatabase;
  const api = (method: string, path: string, body?: unknown) => callApi(env, path, { method, body });

  beforeEach(async () => {
    db = await createTestDatabase(dialect);
    env = db.env;
    await signIn(env);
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

  it("of automation rules, their runs and the notifications they send", async () => {
    const { record, text } = answers();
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
    record("GET notifications", await api("GET", "/api/projects/prj_a/notifications"));
    await expect(text()).toMatchFileSnapshot("__snapshots__/remaining-entities-rest/automations.json");
  });

  it("of webhooks, notification channels and GitHub", async () => {
    const { record, text } = answers();
    const endpoint = record(
      "POST webhook-endpoints",
      await api("POST", "/api/projects/prj_a/webhook-endpoints", { name: "Intake" }),
    );
    record("GET webhook-endpoints", await api("GET", "/api/projects/prj_a/webhook-endpoints"));
    record(
      "POST generic webhook",
      await callApi(env, `/api/webhooks/generic/${endpoint.id}`, {
        method: "POST",
        body: { title: "From hook" },
        email: null,
        headers: { authorization: `Bearer ${endpoint.token}` },
      }),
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
    record(
      "POST github/repositories",
      await api("POST", "/api/workspaces/ws_demo/github/repositories", {
        owner: "octo",
        name: "repo",
        projectId: "prj_a",
      }),
    );
    record("GET github/repositories", await api("GET", "/api/workspaces/ws_demo/github/repositories"));
    await expect(text()).toMatchFileSnapshot("__snapshots__/remaining-entities-rest/integrations.json");
  });

  it("of API tokens", async () => {
    const { record, text } = answers();
    record(
      "POST api-tokens",
      await api("POST", "/api/workspaces/ws_demo/api-tokens", {
        name: "agent",
        accessLevel: "read",
        projectIds: ["prj_a"],
      }),
    );
    record("GET api-tokens", await api("GET", "/api/workspaces/ws_demo/api-tokens"));
    await expect(text()).toMatchFileSnapshot("__snapshots__/remaining-entities-rest/api-tokens.json");
  });

  it("of saved views", async () => {
    const { record, text } = answers();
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
    await expect(text()).toMatchFileSnapshot("__snapshots__/remaining-entities-rest/views.json");
  });

  it("of task templates and the recurrences made from them", async () => {
    const { record, text } = answers();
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
        endsOn: "2099-01-01",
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
    await expect(text()).toMatchFileSnapshot("__snapshots__/remaining-entities-rest/templates-and-recurrences.json");
  });

  it("of the organization: plugins, announcements, the audit log and the instance", async () => {
    const { record, text } = answers();
    // The audit log then holds entries of the organization (the sign-in, the announcement) and of a project.
    expect((await api("POST", "/api/projects/prj_a/webhook-endpoints", { name: "Intake" })).status).toBe(201);
    record("GET plugins catalog", await api("GET", "/api/plugins/catalog"));
    record(
      "POST announcements",
      await api("POST", "/api/workspaces/ws_demo/announcements", { title: "Hi", body: "There" }),
    );
    record("GET announcements", await api("GET", "/api/workspaces/ws_demo/announcements"));
    record("GET audit-logs", await api("GET", "/api/workspaces/ws_demo/audit-logs"));
    record("GET system/instance", await api("GET", "/api/system/instance"));
    await expect(text()).toMatchFileSnapshot("__snapshots__/remaining-entities-rest/organization.json");
  });
});
