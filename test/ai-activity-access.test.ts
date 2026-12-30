/**
 * Who may report and read AI Activity (#94, docs/ai-activity.md): recording tokens (purpose `ai_activity`), which do
 * nothing else, and each project's sharing setting, off until its admins turn it on.
 */
import { beforeEach, describe, expect, it } from "vitest";
import worker from "../packages/cloudflare/src";
import { requireAiActivitySharedUseCase } from "../packages/core/src/application/usecases/manage-ai-activity-settings";
import { normalizeApiTokenInput, tokenRestrictionOf } from "../packages/core/src/domain/api-token";
import type { Env } from "../packages/cloudflare/src/infrastructure/cloudflare/env";
import { createAiActivitySettingsPorts } from "../packages/cloudflare/src/infrastructure/adapters";
import { createD1ApiTokenRepository } from "../packages/cloudflare/src/infrastructure/database/repositories/api-token-repository";
import { authorizeOperation, createRequestAccess } from "../packages/cloudflare/src/presentation/http/access-control";
import { createTestDatabase, type TestDatabase, testDialects } from "./support/databases";

describe("a recording token's input", () => {
  const now = new Date("2026-12-30T00:00:00.000Z");
  const code = (input: Record<string, unknown>) => {
    try {
      normalizeApiTokenInput({ name: "agent", ...input }, now);
      return "accepted";
    } catch (error) {
      return (error as { code: string }).code;
    }
  };

  it("names its projects, writes, and leaves general tokens as they were", () => {
    expect(normalizeApiTokenInput({ name: "a", purpose: "ai_activity", projectIds: ["p"] }, now)).toMatchObject({
      purpose: "ai_activity",
      accessLevel: "write",
      projectIds: ["p"],
    });
    expect(normalizeApiTokenInput({ name: "a" }, now)).toMatchObject({ purpose: "general", accessLevel: "read" });
    expect(code({ purpose: "ai_activity" })).toBe("ai_activity_token_projects_required");
    expect(code({ purpose: "ai_activity", projectIds: ["p"], accessLevel: "read" })).toBe("invalid_token_access_level");
    expect(code({ purpose: "admin", projectIds: ["p"] })).toBe("invalid_token_purpose");
  });
});

describe.each(testDialects)("AI Activity access on %s", (dialect) => {
  let env: Env;
  let db: TestDatabase;

  const as = (email: string) => ({ "CF-Access-Authenticated-User-Email": email });
  const owner = as("owner@example.com");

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
  const mcp = (token: string, method: string, params: Record<string, unknown> = {}) =>
    send("/mcp", {
      method: "POST",
      headers: { authorization: `Bearer ${token}` },
      body: { jsonrpc: "2.0", id: 1, method, params },
    });

  async function createToken(input: Record<string, unknown>, headers = owner) {
    const created = await api("POST", "/api/workspaces/ws_demo/api-tokens", { name: "agent", ...input }, headers);
    if (created.status !== 201) throw new Error(`token not created: ${JSON.stringify(created.body)}`);
    return created.body as { token: string; apiToken: { id: string; purpose: string; accessLevel: string } };
  }
  /** The access of a request made with the token, as /mcp and /api/cli/ build it. */
  async function tokenAccess(tokenId: string) {
    const token = (await createD1ApiTokenRepository(env).findById(tokenId))!;
    const user = (await db.get<{ id: string; email: string; name: string }>(
      "SELECT id, email, name FROM users WHERE id = ?",
      token.userId,
    ))!;
    return createRequestAccess(env, { ...user, group: null } as never, tokenRestrictionOf(token));
  }
  const reportAllowed = async (tokenId: string, projectId: string) => {
    try {
      await authorizeOperation(await tokenAccess(tokenId), "aiActivity.report", projectId);
      await requireAiActivitySharedUseCase(projectId, createAiActivitySettingsPorts(env));
      return "allowed";
    } catch (error) {
      return (error as { code: string }).code;
    }
  };
  const share = (projectId: string, enabled: boolean, headers = owner) =>
    api("PUT", `/api/projects/${projectId}/ai-activity/settings`, { enabled }, headers);

  beforeEach(async () => {
    db = await createTestDatabase(dialect);
    env = db.env;
    if ((await api("GET", "/api/me")).status !== 200) throw new Error("sign-in failed");
    await db.exec(`
      INSERT INTO workspaces (id, name) VALUES ('ws_other', 'Other');
      INSERT INTO projects (id, workspace_id, name, slug) VALUES
        ('prj_a', 'ws_demo', 'A', 'a'), ('prj_b', 'ws_demo', 'B', 'b'), ('prj_x', 'ws_other', 'X', 'x');
      INSERT INTO users (id, email, name) VALUES
        ('usr_ed', 'editor@example.com', 'Editor'), ('usr_vw', 'viewer@example.com', 'Viewer');
      INSERT INTO workspace_members (workspace_id, user_id, role) VALUES
        ('ws_demo', 'usr_ed', 'member'), ('ws_demo', 'usr_vw', 'member');
      INSERT INTO project_members (project_id, user_id, role) VALUES
        ('prj_a', 'usr_ed', 'editor'), ('prj_b', 'usr_ed', 'viewer'), ('prj_a', 'usr_vw', 'viewer');
    `);
  });

  it("issues a recording token for projects its user edits, writing, and lists it with its purpose", async () => {
    const editor = as("editor@example.com");
    const created = await createToken({ purpose: "ai_activity", projectIds: ["prj_a"] }, editor);
    expect(created.apiToken).toMatchObject({ purpose: "ai_activity", accessLevel: "write" });
    const listed = await api("GET", "/api/workspaces/ws_demo/api-tokens", undefined, editor);
    expect(listed.body).toEqual([expect.objectContaining({ id: created.apiToken.id, purpose: "ai_activity" })]);
    // A project the user only views, or no project at all, gets no recording token.
    const viewerOnly = await api(
      "POST",
      "/api/workspaces/ws_demo/api-tokens",
      { name: "x", purpose: "ai_activity", projectIds: ["prj_b"] },
      editor,
    );
    expect(viewerOnly).toMatchObject({ status: 403, body: { error: "forbidden" } });
    const everywhere = await api("POST", "/api/workspaces/ws_demo/api-tokens", { name: "x", purpose: "ai_activity" });
    expect(everywhere).toMatchObject({ status: 400, body: { error: "ai_activity_token_projects_required" } });
    // Existing tokens keep their meaning.
    expect((await createToken({ accessLevel: "write" })).apiToken).toMatchObject({ purpose: "general" });
  });

  it("lists and runs only the report tool, and no CLI route, with a recording token", async () => {
    const { token } = await createToken({ purpose: "ai_activity", projectIds: ["prj_a"] });
    const listed = (await mcp(token, "tools/list")).body.result.tools.map((tool: { name: string }) => tool.name);
    expect(listed).toEqual(["projectflare.ai_activity.publish"]);
    const called = await mcp(token, "tools/call", { name: "projectflare.projects.list", arguments: {} });
    expect(called.body.result).toMatchObject({
      isError: true,
      structuredContent: { error: { code: "token_purpose" } },
    });
    const write = await mcp(token, "tools/call", {
      name: "projectflare.tasks.create",
      arguments: { projectId: "prj_a", title: "x" },
    });
    expect(write.body.result.structuredContent.error.code).toBe("token_purpose");
    const cli = await send("/api/cli/projects", { headers: { authorization: `Bearer ${token}` } });
    expect(cli).toMatchObject({ status: 403, body: { error: "token_purpose" } });
    expect(await db.all("SELECT id FROM tasks WHERE project_id = 'prj_a'")).toEqual([]);
  });

  it("refuses every other operation in core's policy too, and lets no other caller report", async () => {
    const recording = await createToken({ purpose: "ai_activity", projectIds: ["prj_a"] });
    const general = await createToken({ accessLevel: "write", projectIds: ["prj_a"] });
    const access = await tokenAccess(recording.apiToken.id);
    for (const [operation, target] of [
      ["project.read", "prj_a"],
      ["tasks.edit", "prj_a"],
      ["aiActivity.settings.read", "prj_a"],
      ["aiActivity.read", "prj_a"],
      ["workspace.read", "ws_demo"],
      ["projects.list", ""],
    ] as const) {
      await expect(authorizeOperation(access, operation, target || undefined), operation).rejects.toMatchObject({
        code: "token_purpose",
      });
    }
    expect(await access.visibleProjects([{ id: "prj_a", workspaceId: "ws_demo" }])).toEqual([]);
    expect(await access.projectRole("prj_a")).toBeNull();
    expect(await reportAllowed(general.apiToken.id, "prj_a")).toBe("ai_activity_token_required");
    const signedIn = createRequestAccess(env, {
      id: "usr_owner",
      email: "owner@example.com",
      name: "O",
      group: null,
    } as never);
    await expect(authorizeOperation(signedIn, "aiActivity.report", "prj_a")).rejects.toMatchObject({
      code: "ai_activity_token_required",
    });
  });

  it("lets a recording token report only to its own shared projects, while its user edits them", async () => {
    const editor = as("editor@example.com");
    const { apiToken } = await createToken({ purpose: "ai_activity", projectIds: ["prj_a"] }, editor);
    expect(await reportAllowed(apiToken.id, "prj_a")).toBe("ai_activity_not_shared");
    expect((await share("prj_a", true)).status).toBe(200);
    expect(await reportAllowed(apiToken.id, "prj_a")).toBe("allowed");
    // Not its project, another organization's, or one that does not exist: as if it did not exist.
    await share("prj_b", true);
    expect(await reportAllowed(apiToken.id, "prj_b")).toBe("project_not_found");
    expect(await reportAllowed(apiToken.id, "prj_x")).toBe("project_not_found");
    expect(await reportAllowed(apiToken.id, "prj_gone")).toBe("project_not_found");
    // Its user now only views the project, then leaves it.
    await db.exec("UPDATE project_members SET role = 'viewer' WHERE project_id = 'prj_a' AND user_id = 'usr_ed'");
    expect(await reportAllowed(apiToken.id, "prj_a")).toBe("forbidden");
    await db.exec("DELETE FROM project_members WHERE project_id = 'prj_a' AND user_id = 'usr_ed'");
    expect(await reportAllowed(apiToken.id, "prj_a")).toBe("project_not_found");
    // Back as an editor, then sharing turned off again: refused for that.
    await db.exec("INSERT INTO project_members (project_id, user_id, role) VALUES ('prj_a', 'usr_ed', 'editor')");
    expect(await reportAllowed(apiToken.id, "prj_a")).toBe("allowed");
    await share("prj_a", false);
    expect(await reportAllowed(apiToken.id, "prj_a")).toBe("ai_activity_not_shared");
  });

  it("acts only as the token's own user", async () => {
    const editor = as("editor@example.com");
    const { apiToken } = await createToken({ purpose: "ai_activity", projectIds: ["prj_a"] }, editor);
    expect((await tokenAccess(apiToken.id)).user.id).toBe("usr_ed");
  });

  it("stops a recording token that is revoked, expired, or whose user left the organization", async () => {
    const editor = as("editor@example.com");
    const revoked = await createToken({ purpose: "ai_activity", projectIds: ["prj_a"] }, editor);
    expect((await mcp(revoked.token, "tools/list")).status).toBe(200);
    expect((await api("DELETE", `/api/api-tokens/${revoked.apiToken.id}`, undefined, editor)).status).toBe(200);
    expect(await mcp(revoked.token, "tools/list")).toMatchObject({
      status: 401,
      body: { error: { message: "token_revoked" } },
    });

    const expired = await createToken({ purpose: "ai_activity", projectIds: ["prj_a"] }, editor);
    await db.exec(`UPDATE api_tokens SET expires_at = '2020-01-01T00:00:00.000Z' WHERE id = '${expired.apiToken.id}'`);
    expect(await mcp(expired.token, "tools/list")).toMatchObject({
      status: 401,
      body: { error: { message: "token_expired" } },
    });

    const left = await createToken({ purpose: "ai_activity", projectIds: ["prj_a"] }, editor);
    await db.exec("DELETE FROM workspace_members WHERE workspace_id = 'ws_demo' AND user_id = 'usr_ed'");
    expect(await mcp(left.token, "tools/list")).toMatchObject({
      status: 401,
      body: { error: { message: "invalid_token" } },
    });
  });

  it("keeps sharing off until a project admin turns it on, audited, and keeps what was shared when off", async () => {
    const viewer = as("viewer@example.com");
    const editor = as("editor@example.com");
    expect(await api("GET", "/api/projects/prj_a/ai-activity/settings", undefined, viewer)).toMatchObject({
      status: 200,
      body: { projectId: "prj_a", enabled: false, updatedByUserId: null, updatedAt: null },
    });
    expect((await share("prj_a", true, editor)).status).toBe(403);
    expect((await share("prj_a", true, viewer)).status).toBe(403);
    expect(await api("PUT", "/api/projects/prj_a/ai-activity/settings", { enabled: "yes" })).toMatchObject({
      status: 400,
      body: { error: "invalid_field", field: "enabled" },
    });
    const turnedOn = await share("prj_a", true);
    expect(turnedOn.body).toMatchObject({
      enabled: true,
      updatedByUserId: expect.any(String),
      updatedAt: expect.any(String),
    });
    await db.exec(`
      INSERT INTO ai_sessions (id, project_id, actor_user_id, client_session_id, tool, started_at, last_seen_at,
        reported_state, last_state_sequence) VALUES
        ('ais_1', 'prj_a', 'usr_ed', 'c1', 'claude_code', '2026-12-30 00:00:00', '2026-12-30 00:00:00', 'idle', 1);
    `);
    expect((await share("prj_a", false)).body.enabled).toBe(false);
    expect(await db.all("SELECT id FROM ai_sessions")).toEqual([{ id: "ais_1" }]);
    const audit = await db.all<{ action: string; target_id: string; metadata_json: string; outcome: string }>(
      "SELECT action, target_id, metadata_json, outcome FROM audit_logs WHERE action = 'ai_activity.sharing.update' ORDER BY created_at, id",
    );
    // Refused attempts are recorded too, as every audited write is (rows of one second come in any order).
    expect(audit.map((row) => `${row.outcome}:${JSON.parse(row.metadata_json ?? "{}").enabled}`).sort()).toEqual([
      "failure:true",
      "failure:true",
      "failure:yes",
      "success:false",
      "success:true",
    ]);
  });
});
