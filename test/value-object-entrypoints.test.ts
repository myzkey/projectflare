import { beforeEach, describe, expect, it } from "vitest";
import worker from "../packages/cloudflare/src";
import type { Env } from "../packages/cloudflare/src/infrastructure/cloudflare/env";
import { renderedNotification } from "../packages/core/src/domain/automation";
import { parseGitHubRepositoryRef } from "../packages/core/src/domain/github";
import {
  type PluginDescriptor,
  parseApprovedCapabilities,
  parsePluginSettings,
} from "../packages/core/src/domain/plugin";
import type { Task } from "../packages/core/src/domain/task";
import { createTestDatabase, type TestDatabase, testDialects } from "./support/databases";
import { signIn } from "./support/api";

/**
 * The entry points besides the task and project routes (automations, notifications, integrations, plugins,
 * invitations, GitHub deliveries, provisioning): each value is built through a value object in core, so a wrong one
 * is 400 with its code and field and nothing is stored.
 */
describe.each(testDialects)("value objects at the other entry points on %s", (dialect) => {
  let env: Env;
  let db: TestDatabase;

  const owner = { "CF-Access-Authenticated-User-Email": "owner@example.com" };

  async function send(method: string, path: string, body?: BodyInit, headers: Record<string, string> = {}) {
    const response = await worker.fetch(
      new Request(`http://pf.test${path}`, { method, headers: { ...owner, ...headers }, body }),
      env,
    );
    return { status: response.status, body: (await response.json().catch(() => null)) as any };
  }
  const api = (method: string, path: string, body?: unknown) =>
    send(method, path, body === undefined ? undefined : JSON.stringify(body), { "content-type": "application/json" });

  /** Every probe answers 400 (or the given status) with its code (and field, when given). */
  async function expectRefused(probes: [string, string, unknown, string, string?][]) {
    const wrong = [];
    for (const [method, path, body, error, field] of probes) {
      const response = await api(method, path, body);
      if (response.status !== 400 || response.body?.error !== error || (field && response.body?.field !== field)) {
        wrong.push(
          `${method} ${path} ${JSON.stringify(body)?.slice(0, 100)} -> ${response.status} ${JSON.stringify(response.body)}`,
        );
      }
    }
    expect(wrong).toEqual([]);
  }

  const count = async (sql: string) => Number(((await db.get(sql)) as { n: number | string }).n);
  const long = (length: number) => "x".repeat(length);

  async function mcp(name: string, args: Record<string, unknown>) {
    const token = await api("POST", "/api/workspaces/ws_demo/api-tokens", { name: "agent", accessLevel: "write" });
    const response = await worker.fetch(
      new Request("http://pf.test/mcp", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          accept: "application/json, text/event-stream",
          "mcp-protocol-version": "2025-06-18",
          authorization: `Bearer ${token.body.token}`,
        },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } }),
      }),
      env,
    );
    return ((await response.json()) as any).result;
  }

  beforeEach(async () => {
    db = await createTestDatabase(dialect);
    env = db.env;
    await signIn(env);
    await db.exec(`
    INSERT INTO projects (id, workspace_id, name, slug, key, last_task_number) VALUES ('prj_a', 'ws_demo', 'A', 'a', 'A', 1);
    INSERT INTO task_statuses (id, project_id, name, color, position, is_done, is_archived) VALUES
      ('todo', 'prj_a', 'Todo', '#64748b', 1, 0, 0), ('done', 'prj_a', 'Done', '#16a34a', 2, 1, 0);
    INSERT INTO tasks (id, project_id, title, status, number) VALUES ('tsk_a', 'prj_a', 'A', 'todo', 1);
  `);
  });

  describe("B1 automation rules", () => {
    const valid = {
      name: "Done means urgent",
      trigger: { type: "task.status_changed", to: "done" },
      actions: [{ type: "set_priority", priority: "urgent" }],
    };
    const path = "/api/projects/prj_a/automations";

    it("refuses wrong types and sizes in every part of a rule", async () => {
      await expectRefused([
        ["POST", path, { ...valid, name: 1 }, "automation_name_required", "name"],
        ["POST", path, { ...valid, name: long(121) }, "value_too_long", "name"],
        ["POST", path, { ...valid, enabled: "false" }, "invalid_field", "enabled"],
        ["POST", path, { ...valid, cascade: 1 }, "invalid_field", "cascade"],
        ["POST", path, { ...valid, trigger: "task.created" }, "invalid_automation_trigger", "trigger"],
        ["POST", path, { ...valid, trigger: { type: "task.status_changed", to: 5 } }, "invalid_automation_trigger"],
        [
          "POST",
          path,
          { ...valid, trigger: { type: "task.field_changed", field: long(101) } },
          "invalid_automation_trigger",
          "trigger.field",
        ],
        [
          "POST",
          path,
          { ...valid, conditions: [{ field: "tags", op: "contains", value: { a: 1 } }] },
          "invalid_automation_conditions",
          "conditions[0].value",
        ],
        [
          "POST",
          path,
          { ...valid, conditions: [{ field: "tags", op: "in", value: Array(101).fill("a") }] },
          "invalid_automation_conditions",
        ],
        [
          "POST",
          path,
          { ...valid, conditions: [{ field: "tags", op: "in", value: [long(201)] }] },
          "invalid_automation_conditions",
          "conditions[0].value[0]",
        ],
        [
          "POST",
          path,
          { ...valid, actions: [{ type: "notify", title: long(201), body: "" }] },
          "invalid_automation_actions",
          "actions[0].title",
        ],
        [
          "POST",
          path,
          { ...valid, actions: [{ type: "notify", title: "t", body: long(10_001) }] },
          "invalid_automation_actions",
          "actions[0].body",
        ],
        [
          "POST",
          path,
          { ...valid, actions: [{ type: "webhook", url: ["https://hooks.example.com/x"] }] },
          "invalid_automation_actions",
          "actions[0].url",
        ],
        [
          "POST",
          path,
          { ...valid, actions: [{ type: "set_due", inDays: "3" }] },
          "invalid_automation_actions",
          "actions[0].inDays",
        ],
      ]);
      expect(await count("SELECT COUNT(*) AS n FROM automation_rules WHERE project_id = 'prj_a'")).toBe(0);
    });

    it("stores only the keys a rule has, the trimmed webhook URL, and real booleans", async () => {
      const created = await api("POST", path, {
        name: "  Hook  ",
        enabled: false,
        cascade: true,
        extra: "dropped",
        trigger: { type: "task.status_changed", to: "done", from: "", note: "dropped" },
        conditions: [{ field: "priority", op: "in", value: ["high"], junk: long(1000) }],
        actions: [{ type: "webhook", url: `  https://hooks.example.com/x${" ".repeat(1000)}`, secret: "dropped" }],
      });
      expect(created.status).toBe(201);
      const row = (await db.get(
        "SELECT name, enabled, cascades, trigger_json, conditions_json, actions_json FROM automation_rules",
      )) as Record<string, any>;
      expect(row.name).toBe("Hook");
      expect(Number(row.enabled)).toBe(0);
      expect(Number(row.cascades)).toBe(1);
      expect(JSON.parse(row.trigger_json)).toEqual({ type: "task.status_changed", to: "done" });
      expect(JSON.parse(row.conditions_json)).toEqual([{ field: "priority", op: "in", value: ["high"] }]);
      expect(JSON.parse(row.actions_json)).toEqual([{ type: "webhook", url: "https://hooks.example.com/x" }]);
    });

    it("still loads and runs a rule stored with keys it no longer has", async () => {
      await db.exec(`
        INSERT INTO automation_rules (id, project_id, name, enabled, trigger_json, conditions_json, actions_json, cascades)
        VALUES ('rule_old', 'prj_a', 'Old', 1,
          '{"type":"task.status_changed","to":"done","legacy":true}',
          '[{"field":"priority","op":"neq","value":"urgent","legacy":1}]',
          '[{"type":"set_priority","priority":"urgent","legacy":"x"}]', 0);
      `);
      const listed = await api("GET", path);
      expect(listed.body.map((rule: { id: string }) => rule.id)).toEqual(["rule_old"]);
      expect((await api("PATCH", "/api/tasks/tsk_a", { status: "done" })).status).toBe(200);
      expect(((await db.get("SELECT priority FROM tasks WHERE id = 'tsk_a'")) as any).priority).toBe("urgent");
    });
  });

  describe("B2 notifications", () => {
    it("refuses a blank, wrong or too long title or body on REST and MCP alike", async () => {
      const path = "/api/projects/prj_a/notifications";
      await expectRefused([
        ["POST", path, { title: " ", body: "b" }, "notification_title_and_body_required", "title"],
        ["POST", path, { title: "t", body: "  " }, "notification_title_and_body_required", "body"],
        ["POST", path, { title: 1, body: "b" }, "invalid_field", "title"],
        ["POST", path, { title: long(201), body: "b" }, "value_too_long", "title"],
        ["POST", path, { title: "t", body: long(10_001) }, "value_too_long", "body"],
        ["POST", path, { title: "t\u0000", body: "b" }, "invalid_text", "title"],
      ]);
      for (const args of [
        { title: long(201), body: "b" },
        { title: "t", body: long(10_001) },
        { title: " ", body: "b" },
      ]) {
        expect(await mcp("projectflare.notifications.send", { projectId: "prj_a", ...args })).toMatchObject({
          isError: true,
        });
      }
      expect(await count("SELECT COUNT(*) AS n FROM notifications WHERE project_id = 'prj_a'")).toBe(0);

      expect((await api("POST", path, { title: "  Hello ", body: " World " })).status).toBe(202);
      expect(await db.get("SELECT title, body FROM notifications WHERE project_id = 'prj_a'")).toEqual({
        title: "Hello",
        body: "World",
      });
    });

    it("cuts an automation's notification to the limits rather than failing the run", async () => {
      await db.exec(`UPDATE tasks SET title = '${long(500)}' WHERE id = 'tsk_a'`);
      const created = await api("POST", "/api/projects/prj_a/automations", {
        name: "Tell",
        trigger: { type: "task.status_changed", to: "done" },
        actions: [{ type: "notify", title: "Done: {{task.title}}", body: "" }],
      });
      expect(created.status).toBe(201);
      await api("PATCH", "/api/tasks/tsk_a", { status: "done" });
      const notification = (await db.get("SELECT title, body FROM notifications WHERE source = 'automation'")) as any;
      expect(notification.title).toHaveLength(200);
      expect(notification.body).toBe(notification.title);
    });
  });

  it("B3: takes a GitHub repository only by GitHub's own names, and derives its URL", async () => {
    const path = "/api/workspaces/ws_demo/github/repositories";
    await expectRefused([
      ["POST", path, { owner: 1, name: "repo" }, "invalid_github_repository", "owner"],
      ["POST", path, { owner: "", name: "repo" }, "github_owner_and_name_required", "owner"],
      ["POST", path, { owner: "-bad", name: "repo" }, "invalid_github_repository", "owner"],
      ["POST", path, { owner: long(40), name: "repo" }, "invalid_github_repository", "owner"],
      ["POST", path, { owner: "octo", name: ".." }, "invalid_github_repository", "name"],
      ["POST", path, { owner: "octo", name: long(101) }, "invalid_github_repository", "name"],
      [
        "POST",
        path,
        { owner: "octo", name: "repo", repositoryUrl: "https://evil.example/octo/repo" },
        "invalid_github_repository",
        "repositoryUrl",
      ],
      [
        "POST",
        path,
        { owner: "octo", name: "repo", repositoryUrl: `https://github.com/octo/repo/${long(3000)}` },
        "invalid_github_repository",
        "repositoryUrl",
      ],
      ["POST", path, { owner: "octo", name: "repo", projectId: 5 }, "invalid_field", "projectId"],
    ]);
    expect(await count("SELECT COUNT(*) AS n FROM github_repositories WHERE owner = 'octo'")).toBe(0);
    const linked = await api("POST", path, {
      owner: "octo",
      name: "repo.js",
      projectId: "prj_a",
      repositoryUrl: "https://github.com/Octo/repo.js.git",
    });
    expect(linked.status).toBe(201);
    expect(linked.body.repositoryUrl).toBe("https://github.com/octo/repo.js");
    expect(await db.get("SELECT github_repository_url AS url FROM projects WHERE id = 'prj_a'")).toEqual({
      url: "https://github.com/octo/repo.js",
    });
  });

  it("B4: refuses a webhook endpoint name or source of the wrong type or size", async () => {
    const path = "/api/projects/prj_a/webhook-endpoints";
    await expectRefused([
      ["POST", path, { name: 1 }, "invalid_field", "name"],
      ["POST", path, { name: long(121) }, "value_too_long", "name"],
      ["POST", path, { source: long(101) }, "value_too_long", "source"],
      ["POST", path, { source: { a: 1 } }, "invalid_field", "source"],
      ["POST", path, { defaultPriority: "asap" }, "invalid_priority", "defaultPriority"],
    ]);
    expect(await count("SELECT COUNT(*) AS n FROM webhook_endpoints WHERE project_id = 'prj_a'")).toBe(0);
    const created = await api("POST", path, { name: " Intake ", source: " form " });
    expect(created.status).toBe(201);
    const row = (await db.get("SELECT name, mapping_json FROM webhook_endpoints WHERE project_id = 'prj_a'")) as any;
    expect(row.name).toBe("Intake");
    expect(JSON.parse(row.mapping_json)).toEqual({ source: "form", defaultPriority: "medium" });
  });

  it("B5: refuses a notification channel name or URL of the wrong type, and an unknown channel type", async () => {
    const path = "/api/projects/prj_a/notification-channels";
    const url = "https://hooks.example.com/services/T/B/x";
    await expectRefused([
      ["POST", path, { name: 1, targetUrl: url }, "invalid_field", "name"],
      ["POST", path, { name: long(121), targetUrl: url }, "value_too_long", "name"],
      ["POST", path, { targetUrl: 5 }, "invalid_notification_target_url", "targetUrl"],
      ["POST", path, { channelType: "teams", targetUrl: url }, "invalid_channel_type", "channelType"],
      ["POST", path, { channelType: 1, targetUrl: url }, "invalid_channel_type", "channelType"],
    ]);
    expect(await count("SELECT COUNT(*) AS n FROM notification_channels WHERE project_id = 'prj_a'")).toBe(0);
    expect((await api("POST", path, { channelType: "slack", targetUrl: ` ${url} ` })).status).toBe(201);
    expect(
      await db.get("SELECT name, channel_type, target_url FROM notification_channels WHERE project_id = 'prj_a'"),
    ).toEqual({
      name: "slack channel",
      channel_type: "slack",
      target_url: url,
    });
  });

  it("B6: installs a plugin only with known, requested capabilities and settings its descriptor takes", async () => {
    const path = "/api/workspaces/ws_demo/plugins";
    const plugin = "projectflare-task-audit";
    const capabilities = ["hooks.tasks:register", "storage:kv"];
    await expectRefused([
      ["POST", path, { pluginId: 1 }, "invalid_plugin_id", "pluginId"],
      ["POST", path, { pluginId: plugin, approvedCapabilities: "storage:kv" }, "invalid_plugin_capability"],
      [
        "POST",
        path,
        { pluginId: plugin, approvedCapabilities: [...capabilities, "root:everything"] },
        "invalid_plugin_capability",
      ],
      [
        "POST",
        path,
        { pluginId: plugin, approvedCapabilities: [...capabilities, "network:request"] },
        "plugin_capability_not_requested",
      ],
      ["POST", path, { pluginId: plugin, approvedCapabilities: ["storage:kv"] }, "plugin_capability_consent_required"],
      [
        "POST",
        path,
        { pluginId: plugin, approvedCapabilities: capabilities, settings: { mode: "x" } },
        "invalid_plugin_settings",
        "settings.mode",
      ],
      [
        "POST",
        path,
        { pluginId: plugin, approvedCapabilities: capabilities, settings: [1] },
        "invalid_plugin_settings",
        "settings",
      ],
    ]);
    expect(await count(`SELECT COUNT(*) AS n FROM installed_plugins WHERE plugin_id = '${plugin}'`)).toBe(0);
    expect((await api("POST", path, { pluginId: plugin, approvedCapabilities: capabilities })).status).toBe(201);
    expect(
      JSON.parse(
        ((await db.get(`SELECT capabilities_json AS c FROM installed_plugins WHERE plugin_id = '${plugin}'`)) as any).c,
      ),
    ).toEqual(capabilities);
    await expectRefused([["PATCH", `${path}/${plugin}`, { enabled: "false" }, "invalid_field", "enabled"]]);
  });

  it("B7: takes an invitation's email through the Email rule, and refuses non-strings rather than dropping them", async () => {
    const path = "/api/workspaces/ws_demo/invitations";
    await expectRefused([
      ["POST", path, { email: 1 }, "invalid_email", "email"],
      ["POST", path, { email: `${long(250)}@example.com` }, "invalid_email", "email"],
      ["POST", path, { email: "a@b" }, "invalid_email", "email"],
      ["POST", path, { email: "new@example.com", role: "owner" }, "invalid_role", "role"],
      ["POST", path, { email: "new@example.com", projectId: 5 }, "invalid_field", "projectId"],
      ["POST", "/api/projects/prj_a/members", { userId: 5, role: "editor" }, "invalid_field", "userId"],
    ]);
    expect(await count("SELECT COUNT(*) AS n FROM workspace_invitations")).toBe(0);
    expect((await api("POST", path, { email: "  New@Example.COM " })).status).toBe(201);
    expect(await db.get("SELECT email, role FROM workspace_invitations")).toEqual({
      email: "new@example.com",
      role: "member",
    });
  });

  describe("B8 GitHub deliveries", () => {
    const secret = "github-test-secret";
    async function deliver(headers: Record<string, string>, payload: Record<string, unknown>) {
      const body = JSON.stringify({ repository: { full_name: "octo/repo" }, ...payload });
      const key = await crypto.subtle.importKey(
        "raw",
        new TextEncoder().encode(secret),
        { name: "HMAC", hash: "SHA-256" },
        false,
        ["sign"],
      );
      const mac = Buffer.from(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(body))).toString("hex");
      const response = await worker.fetch(
        new Request("http://pf.test/api/github/webhook", {
          method: "POST",
          headers: { "x-hub-signature-256": `sha256=${mac}`, ...headers },
          body,
        }),
        env,
      );
      return { status: response.status, body: (await response.json()) as any };
    }
    const issueUrl = "https://github.com/octo/repo/issues/1";
    const comment = (id: number, body: string, action = "created") => ({
      action,
      issue: { number: 1, title: "A", html_url: issueUrl },
      comment: { id, body, user: { login: "octocat" } },
    });

    beforeEach(async () => {
      env = { ...env, GITHUB_WEBHOOK_SECRET: secret } as Env;
      await api("POST", "/api/workspaces/ws_demo/github/repositories", {
        owner: "octo",
        name: "repo",
        projectId: "prj_a",
      });
      await db.exec(
        `INSERT INTO github_issue_links (project_id, issue_url, task_id, claimed_at)
          VALUES ('prj_a', '${issueUrl}', 'tsk_a', '2026-01-01T00:00:00.000Z')`,
      );
    });

    it("refuses event and delivery headers that are not GitHub's, once signed", async () => {
      for (const headers of [
        { "x-github-event": long(101) },
        { "x-github-event": "issues", "x-github-delivery": long(101) },
        { "x-github-event": "issue comment" },
      ] as Record<string, string>[]) {
        const response = await deliver(headers, comment(1, "hi"));
        expect(response).toMatchObject({ status: 400, body: { error: "invalid_github_delivery" } });
      }
      const action = await deliver({ "x-github-event": "issue_comment" }, { ...comment(1, "hi"), action: long(101) });
      expect(action).toMatchObject({ status: 400, body: { error: "invalid_github_delivery", field: "action" } });
      expect(await count("SELECT COUNT(*) AS n FROM webhook_events")).toBe(0);
    });

    it("syncs comments under the comment rules: an empty or too long one is skipped", async () => {
      const event = { "x-github-event": "issue_comment" };
      expect((await deliver({ ...event, "x-github-delivery": "d-1" }, comment(1, "   "))).status).toBe(202);
      expect((await deliver({ ...event, "x-github-delivery": "d-2" }, comment(2, long(100_000)))).status).toBe(202);
      expect(await count("SELECT COUNT(*) AS n FROM task_comments WHERE task_id = 'tsk_a'")).toBe(0);
      const skipped = await db.all("SELECT error FROM webhook_events WHERE status = 'skipped' ORDER BY external_id");
      expect(skipped).toEqual([{ error: "invalid_comment" }, { error: "invalid_comment" }]);

      expect((await deliver({ ...event, "x-github-delivery": "d-3" }, comment(3, " Looks good "))).status).toBe(202);
      expect(await db.get("SELECT body FROM task_comments WHERE task_id = 'tsk_a'")).toEqual({
        body: "[GitHub:octocat] Looks good",
      });
    });
  });
});

describe.each(testDialects)("B9 provisioning on %s", (dialect) => {
  it("gives the provisioned owner a name only under the profile rule (80 characters)", async () => {
    const db = await createTestDatabase(dialect);
    const issuer = "https://idp.example.com/";
    const env = {
      ...db.env,
      AUTH_MODE: "managed",
      MANAGED_INSTANCE_ID: "inst_a",
      OIDC_ISSUER: issuer,
      OIDC_AUDIENCE: "projectflare",
      OIDC_JWKS_URL: "https://idp.example.com/.well-known/jwks.json",
      PROVISIONING_SECRET: "provisioning-secret",
    } as Env;
    const provision = async (owner: Record<string, unknown>) => {
      const response = await worker.fetch(
        new Request("http://pf.test/api/system/provision", {
          method: "POST",
          headers: { authorization: "Bearer provisioning-secret", "content-type": "application/json" },
          body: JSON.stringify({ instanceId: "inst_a", owner }),
        }),
        env,
      );
      return { status: response.status, body: (await response.json()) as any };
    };
    const owner = { issuer, subject: "owner-sub", email: "owner@example.com" };
    expect(await provision({ ...owner, name: "x".repeat(81) })).toMatchObject({
      status: 400,
      body: { error: "invalid_name", field: "name" },
    });
    expect(await provision({ ...owner, name: 5 })).toMatchObject({ status: 400, body: { error: "invalid_name" } });
    expect(await db.get("SELECT COUNT(*) AS n FROM system_provisioning")).toMatchObject({ n: 0 });
    expect((await provision({ ...owner, name: "  Ada   Lovelace " })).status).toBe(200);
    expect(await db.get("SELECT name FROM users WHERE email = 'owner@example.com'")).toEqual({
      name: "Ada Lovelace",
    });
  });
});

describe("entry point value objects in the domain", () => {
  const descriptor: PluginDescriptor = {
    id: "p",
    name: "P",
    version: "1.0.0",
    description: "",
    entrypoint: "test:p",
    capabilities: ["storage:kv", "settings:read"],
    settingsSchema: {
      properties: {
        mode: { type: "string", enum: ["fast", "slow"] },
        label: { type: "string", maxLength: 10 },
        retries: { type: "integer", minimum: 0, maximum: 5 },
        verbose: { type: "boolean" },
      },
      required: ["mode"],
    },
  };
  const code = (run: () => unknown) => {
    try {
      run();
      return null;
    } catch (error) {
      return [(error as { code: string }).code, (error as { details?: { field?: string } }).details?.field];
    }
  };

  it("checks plugin settings against the descriptor's settingsSchema", () => {
    expect(parsePluginSettings({ mode: "fast", retries: 2, verbose: true, label: "ok" }, descriptor)).toEqual({
      mode: "fast",
      retries: 2,
      verbose: true,
      label: "ok",
    });
    for (const [settings, field] of [
      [{}, "settings.mode"],
      [{ mode: "turbo" }, "settings.mode"],
      [{ mode: "fast", label: "x".repeat(11) }, "settings.label"],
      [{ mode: "fast", retries: 1.5 }, "settings.retries"],
      [{ mode: "fast", retries: 6 }, "settings.retries"],
      [{ mode: "fast", verbose: "yes" }, "settings.verbose"],
      [{ mode: "fast", other: 1 }, "settings.other"],
      [{ mode: "fast", label: "a\u0000" }, "settings.label"],
      [new Map(), "settings"],
    ] as const) {
      expect(code(() => parsePluginSettings(settings, descriptor))).toEqual(["invalid_plugin_settings", field]);
    }
    expect(code(() => parsePluginSettings({ mode: "x".repeat(20_000) }, descriptor))).toEqual([
      "invalid_plugin_settings",
      "settings",
    ]);
    // Without a schema, a plugin takes no settings.
    const { settingsSchema: _schema, ...plain } = descriptor;
    expect(parsePluginSettings(undefined, plain)).toBeNull();
    expect(code(() => parsePluginSettings({ a: 1 }, plain))).toEqual(["invalid_plugin_settings", "settings.a"]);
  });

  it("approves each requested capability once, and nothing else", () => {
    expect(parseApprovedCapabilities(["storage:kv", "settings:read", "storage:kv"], descriptor)).toEqual([
      "storage:kv",
      "settings:read",
    ]);
    expect(code(() => parseApprovedCapabilities(null, descriptor))).toEqual([
      "plugin_capability_consent_required",
      "approvedCapabilities",
    ]);
  });

  it("derives a repository's URL from its owner and name", () => {
    expect(
      parseGitHubRepositoryRef({ owner: " octo ", name: "repo", url: "https://www.github.com/octo/repo/" }),
    ).toEqual({ owner: "octo", name: "repo", url: "https://github.com/octo/repo" });
    expect(parseGitHubRepositoryRef({ owner: "dev_corp", name: "a.b-c_d" }).url).toBe(
      "https://github.com/dev_corp/a.b-c_d",
    );
    expect(code(() => parseGitHubRepositoryRef({ owner: "octo-", name: "repo" }))).toEqual([
      "invalid_github_repository",
      "owner",
    ]);
  });

  it("fits an automation's notification to the limits without splitting a character", () => {
    const task = { id: "t", title: `${"x".repeat(199)}😀`, status: "todo", priority: "low", dueOn: null } as Task;
    const rendered = renderedNotification({ type: "notify", title: "{{task.title}}", body: "" }, task, "Rule");
    expect(rendered.title).toBe("x".repeat(199));
    expect(rendered.body).toBe(rendered.title);
    const blank = renderedNotification({ type: "notify", title: "{{task.due_on}}", body: "b" }, task, "Rule");
    expect(blank).toEqual({ title: "Rule", body: "b" });
  });
});
