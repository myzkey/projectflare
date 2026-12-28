import { beforeEach, describe, expect, it } from "vitest";
import worker from "../packages/cloudflare/src";
import type { Env } from "../packages/cloudflare/src/infrastructure/cloudflare/env";
import { createD1AuditLog } from "../packages/cloudflare/src/infrastructure/database/repositories/audit-log-repository";
import { forgetInstanceSettings } from "../packages/cloudflare/src/infrastructure/database/repositories/instance-settings-repository";
import { createTestDatabase, type TestDatabase, testDialects } from "./support/databases";

const owner = "owner@example.com";
const member = "member@example.com";
const stranger = "stranger@example.com";

describe.each(testDialects)("the audit log of settings on %s", (dialect) => {
  let db: TestDatabase;
  let env: Env;
  let memberId: string;

  const call = (email: string, method: string, path: string, body?: unknown) =>
    worker.fetch(
      new Request(`https://pf.test${path}`, {
        method,
        headers: { "CF-Access-Authenticated-User-Email": email, "content-type": "application/json" },
        body: body === undefined ? undefined : JSON.stringify(body),
      }),
      env,
    );
  const entries = async () =>
    (
      await db.all<{ action: string; outcome: string; target_id: string; metadata_json: string | null }>(
        "SELECT action, outcome, target_id, metadata_json FROM audit_logs WHERE workspace_id = 'ws_demo'",
      )
    ).map((row) => ({
      action: row.action,
      outcome: row.outcome,
      target: row.target_id,
      metadata: JSON.parse(row.metadata_json ?? "{}"),
    }));
  const last = async (action: string) => (await entries()).filter((entry) => entry.action === action);

  beforeEach(async () => {
    db = await createTestDatabase(dialect);
    env = db.env;
    await call(owner, "GET", "/api/me");
    await call(stranger, "GET", "/api/me");
    await call(owner, "POST", "/api/workspaces/ws_demo/invitations", { email: member, role: "member" });
    await call(member, "GET", "/api/me");
    memberId = (await db.get("SELECT id FROM users WHERE email = ?", member))?.id;
    await db.exec("INSERT INTO projects (id, workspace_id, name, slug) VALUES ('p1', 'ws_demo', 'P', 'p1')");
  });

  it("records the first owner, an invitation and its acceptance, once", async () => {
    await call(member, "GET", "/api/me");
    const invitation = await db.get("SELECT id FROM workspace_invitations");
    expect(await last("workspace.first_owner")).toMatchObject([{ outcome: "success", metadata: { role: "owner" } }]);
    expect(await last("invitation.create")).toEqual([
      { action: "invitation.create", outcome: "success", target: invitation?.id, metadata: { role: "member" } },
    ]);
    expect(await last("invitation.accept")).toMatchObject([{ target: invitation?.id }]);
  });

  it("records changes of roles and members, and the refused ones of members", async () => {
    await call(owner, "POST", "/api/projects/p1/members", { userId: memberId, role: "viewer" });
    await call(member, "PATCH", `/api/projects/p1/members/${memberId}`, { role: "admin" });
    await call(owner, "DELETE", `/api/workspaces/ws_demo/members/${memberId}`);
    expect(await last("project_member.add")).toMatchObject([
      { target: memberId, metadata: { userId: memberId, role: "viewer" } },
    ]);
    expect(await last("project_member.change_role")).toMatchObject([
      { outcome: "failure", metadata: { role: "admin", error: "forbidden" } },
    ]);
    expect(await last("member.remove")).toMatchObject([{ outcome: "success", target: memberId }]);
  });

  it("records integrations and exports without a URL or token", async () => {
    const url = "https://hooks.slack.com/services/secret-part";
    await call(owner, "POST", "/api/projects/p1/notification-channels", { channelType: "slack", targetUrl: url });
    const made = await call(owner, "POST", "/api/projects/p1/webhook-endpoints", { name: "In" });
    const { id, token } = (await made.json()) as { id: string; token: string };
    await call(owner, "DELETE", `/api/projects/p1/webhook-endpoints/${id}`);
    await call(owner, "POST", "/api/projects/p1/export");
    const all = await entries();
    expect(all.slice().map((entry) => entry.action)).toEqual(
      expect.arrayContaining([
        "notification_channel.create",
        "webhook_endpoint.create",
        "webhook_endpoint.delete",
        "project.export",
      ]),
    );
    expect(JSON.stringify(all)).not.toContain("secret-part");
    expect(JSON.stringify(all)).not.toContain(token);
  });

  it("records the fields of a snake_case body as the handler reads them", async () => {
    const url = "https://hooks.slack.com/services/secret-part";
    await call(owner, "POST", "/api/projects/p1/notification-channels", { channel_type: "slack", target_url: url });
    await call(owner, "POST", "/api/workspaces/ws_demo/github/repositories", {
      project_id: "p1",
      owner: "octo",
      name: "repo",
    });
    expect(await last("notification_channel.create")).toMatchObject([{ metadata: { channelType: "slack" } }]);
    expect(await last("github_repository.link")).toMatchObject([{ metadata: { projectId: "p1" } }]);
    // The camelCase spelling wins, as in the handler.
    await call(owner, "POST", "/api/projects/p1/notification-channels", {
      channelType: "webhook",
      channel_type: "slack",
      targetUrl: "https://example.com/hook",
    });
    expect((await last("notification_channel.create"))[1]).toMatchObject({ metadata: { channelType: "webhook" } });
  });

  it("does not let a stranger write to it, nor records reading", async () => {
    const before = (await entries()).length;
    expect((await call(stranger, "DELETE", `/api/workspaces/ws_demo/members/${memberId}`)).status).toBe(404);
    expect((await call(stranger, "POST", "/api/projects/p1/export")).status).toBe(404);
    await call(owner, "GET", "/api/workspaces/ws_demo/members");
    expect(await entries()).toHaveLength(before);
  });

  it("takes nothing from any writer while the instance is read-only", async () => {
    const setState = async (state: string) => {
      await db.exec(
        `INSERT INTO instance_settings (id, limits_json, state) VALUES ('instance', '{}', '${state}') ON CONFLICT (id) DO UPDATE SET state = excluded.state`,
      );
      forgetInstanceSettings(env);
    };
    const entry = {
      workspaceId: "ws_demo",
      actorUserId: null,
      actorType: "system" as const,
      source: "automation" as const,
      operationId: "op",
      action: "test.write",
      targetType: "workspace",
      outcome: "success" as const,
    };
    // Cached as active in this isolate first: the guard does not rely on the cache.
    await call(owner, "GET", "/api/workspaces/ws_demo");
    await db.exec(
      "INSERT INTO instance_settings (id, limits_json, state) VALUES ('instance', '{}', 'read_only') ON CONFLICT (id) DO UPDATE SET state = excluded.state",
    );
    await createD1AuditLog(env).record(entry);
    await setState("read_only");
    await call(owner, "POST", "/api/workspaces/ws_demo/api-tokens", { name: "t", accessLevel: "read" });
    await call(owner, "DELETE", `/api/workspaces/ws_demo/members/${memberId}`);
    expect(await last("test.write")).toEqual([]);
    expect(await last("member.remove")).toEqual([]);
    expect((await entries()).filter((row) => row.action.startsWith("api_token"))).toEqual([]);
    await setState("active");
    await createD1AuditLog(env).record(entry);
    expect(await last("test.write")).toHaveLength(1);
  });

  it("does not let a removed member back in by an invitation left open", async () => {
    await db.exec(`
      INSERT INTO workspace_invitations (id, workspace_id, email, role, token_hash, invited_by_user_id, expires_at)
        SELECT 'left', 'ws_demo', '${member}', 'admin', 'h', id, '2999-01-01T00:00:00.000Z' FROM users WHERE email = '${owner}';
    `);
    await call(owner, "DELETE", `/api/workspaces/ws_demo/members/${memberId}`);
    await call(member, "GET", "/api/me");
    expect((await call(member, "GET", "/api/workspaces/ws_demo")).status).toBe(404);
    expect((await call(member, "GET", "/api/projects/p1")).status).toBe(404);
  });
});
