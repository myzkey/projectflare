import { beforeEach, describe, expect, it, vi } from "vitest";
import worker from "../packages/cloudflare/src";
import type { Env } from "../packages/cloudflare/src/infrastructure/cloudflare/env";
import {
  createAuditLogReaderRepository,
  createAuditScopesRepository,
} from "../packages/cloudflare/src/infrastructure/database/repositories/audit-log-repository";
import { createD1UserRepository } from "../packages/cloudflare/src/infrastructure/database/repositories/user-repository";
import { createWebhookEventRepository } from "../packages/cloudflare/src/infrastructure/database/repositories/webhook-event-repository";
import { auditedWorkspaceUseCase, listAuditLogsUseCase } from "../packages/core/src/application/usecases/audit-log";
import { authenticateTokenCallerUseCase } from "../packages/core/src/application/usecases/manage-api-tokens";
import { listAutomationRunsUseCase } from "../packages/core/src/application/usecases/manage-automations";
import { recurrenceOfTaskUseCase } from "../packages/core/src/application/usecases/manage-recurrences";
import { listGitHubEventsUseCase } from "../packages/core/src/application/usecases/webhook-events";
import type { ApiToken } from "../packages/core/src/domain/api-token";
import { listLimit } from "../packages/core/src/domain/values";
import { gitHubEventListLimit, receiveWebhookEvent } from "../packages/core/src/domain/webhook";
import type { ApiTokenUseCasePorts } from "../packages/core/src/ports/api-tokens";
import type { RecurrenceRepository } from "../packages/core/src/ports/recurrences";
import { createTestDatabase, type TestDatabase, testDialects } from "./support/databases";

// The reads the HTTP layer used to make itself (SQL in routes, lookups.ts): now core query use cases over ports.
describe("list limits", () => {
  it("take the number asked for within 1 to the maximum, and the default for none or not a number", () => {
    expect(listLimit(null)).toBe(50);
    expect(listLimit("")).toBe(50);
    expect(listLimit("abc")).toBe(50);
    expect(listLimit("0")).toBe(50);
    expect(listLimit("-5")).toBe(1);
    expect(listLimit("120")).toBe(120);
    expect(listLimit("5000")).toBe(200);
    expect(listLimit(undefined, 30, 100)).toBe(30);
    expect(listLimit(500, 30, 100)).toBe(100);
  });

  it("cut a fraction off, so a list never asks the database for 2.5 rows", () => {
    expect(listLimit("2.5")).toBe(2);
    expect(listLimit("0.5")).toBe(50);
    expect(listLimit("-0.5")).toBe(50);
    expect(listLimit("Infinity")).toBe(200);
    expect(listLimit("0", 30, 100)).toBe(30);
  });
});

describe("audit log use cases", () => {
  it("list a page of the organization's log, with the limit and filters decided in core", async () => {
    const list = vi.fn(async () => []);
    await listAuditLogsUseCase({ workspaceId: "ws", source: "", before: null, limit: null }, { auditLogs: { list } });
    await listAuditLogsUseCase(
      { workspaceId: "ws", source: "mcp", before: "2026-12-01 00:00:00", limit: "999" },
      { auditLogs: { list } },
    );
    expect(list.mock.calls).toEqual([
      [{ workspaceId: "ws", source: null, before: null, limit: 50 }],
      [{ workspaceId: "ws", source: "mcp", before: "2026-12-01 00:00:00", limit: 200 }],
    ]);
  });

  it("find an audited change's organization: the one named, else the project's, else the invitation's", async () => {
    const scopes = {
      workspaceOfProject: vi.fn(async (id: string) => `ws_of_${id}`),
      workspaceOfInvitation: vi.fn(async (id: string) => `ws_of_${id}`),
    };
    expect(await auditedWorkspaceUseCase({ workspaceId: "ws", projectId: "p", invitationId: "i" }, scopes)).toBe("ws");
    expect(await auditedWorkspaceUseCase({ projectId: "p", invitationId: "i" }, scopes)).toBe("ws_of_p");
    expect(await auditedWorkspaceUseCase({ invitationId: "i" }, scopes)).toBe("ws_of_i");
    expect(await auditedWorkspaceUseCase({ userId: "u" } as never, scopes)).toBeNull();
    expect(scopes.workspaceOfProject).toHaveBeenCalledTimes(1);
    expect(scopes.workspaceOfInvitation).toHaveBeenCalledTimes(1);
  });
});

describe("query use cases", () => {
  it("list a project's latest GitHub events: that source only, at most gitHubEventListLimit", async () => {
    const listBySource = vi.fn(async () => []);
    await listGitHubEventsUseCase("prj", { webhookEvents: { listBySource } });
    expect(listBySource).toHaveBeenCalledWith("prj", "github", gitHubEventListLimit);
    expect(gitHubEventListLimit).toBe(20);
  });

  it("list a project's automation runs within the list limit", async () => {
    const listRuns = vi.fn(async () => []);
    await listAutomationRunsUseCase({ projectId: "prj", limit: null }, { listRuns });
    await listAutomationRunsUseCase({ projectId: "prj", limit: "7" }, { listRuns });
    expect(listRuns.mock.calls).toEqual([
      ["prj", 50],
      ["prj", 7],
    ]);
  });

  it("find the recurrence that made a task", async () => {
    const origin = { id: "rec", template_name: "Weekly", occurrence_date: "2026-12-07" };
    const findByTask = vi.fn(async (taskId: string) => (taskId === "t1" ? origin : null));
    const ports = { recurrences: { findByTask } as unknown as RecurrenceRepository };
    expect(await recurrenceOfTaskUseCase("t1", ports)).toEqual(origin);
    expect(await recurrenceOfTaskUseCase("t2", ports)).toBeNull();
  });
});

describe("token callers", () => {
  const token = {
    id: "tok",
    workspaceId: "ws",
    userId: "usr",
    revokedAt: null,
    expiresAt: null,
  } as unknown as ApiToken;
  const ports = (user: { id: string; email: string; name: string } | null) => ({
    ids: { create: () => "id" },
    clock: { now: () => "2026-12-01T00:00:00.000Z" },
    secrets: { create: () => "s", hash: async (value: string) => `h:${value}` },
    tokens: { findByHash: async () => token, touch: vi.fn(async () => undefined) },
    access: {
      workspaceRole: async () => "member",
      isWorkspaceAdmin: async () => false,
      accessibleProjectIds: async () => [],
    },
    users: { findById: vi.fn(async () => user) },
  });

  it("are the token and the person it acts for", async () => {
    const user = { id: "usr", email: "a@example.com", name: "A" };
    const given = ports(user);
    expect(
      await authenticateTokenCallerUseCase("pft_x", given as unknown as ApiTokenUseCasePorts & typeof given),
    ).toEqual({ token, user });
    expect(given.users.findById).toHaveBeenCalledWith("usr");
  });

  it("are refused like an unknown token when the person is gone", async () => {
    const given = ports(null);
    await expect(
      authenticateTokenCallerUseCase("pft_x", given as unknown as ApiTokenUseCasePorts & typeof given),
    ).rejects.toMatchObject({ code: "invalid_token", status: 401 });
  });
});

describe.each(testDialects)("the query ports on %s", (dialect) => {
  let db: TestDatabase;
  let env: Env;
  let ownerId: string;
  const owner = "owner@example.com";
  const call = (path: string) =>
    worker.fetch(
      new Request(`https://pf.test${path}`, { headers: { "CF-Access-Authenticated-User-Email": owner } }),
      env,
    );

  beforeEach(async () => {
    db = await createTestDatabase(dialect);
    env = db.env;
    await call("/api/me");
    ownerId = (await db.get<{ id: string }>("SELECT id FROM users WHERE email = ?", owner))!.id;
    await db.exec(`
      INSERT INTO projects (id, workspace_id, name, slug, key) VALUES ('p1', 'ws_demo', 'P', 'p1', 'PA');
      INSERT INTO workspace_invitations (id, workspace_id, email, role, token_hash, invited_by_user_id, expires_at)
        VALUES ('inv1', 'ws_demo', 'x@example.com', 'member', 'h', '${ownerId}', '2999-01-01T00:00:00.000Z');
      INSERT INTO workspaces (id, name) VALUES ('ws_other', 'Other');
      DELETE FROM audit_logs;
      INSERT INTO audit_logs (id, workspace_id, actor_user_id, action, target_type, source, outcome, created_at)
        VALUES ('a1', 'ws_demo', '${ownerId}', 'project.create', 'project', 'ui', 'success', '2026-12-01 00:00:01'),
               ('a2', 'ws_demo', NULL, 'tool.call', 'task', 'mcp', 'success', '2026-12-01 00:00:02'),
               ('a3', 'ws_demo', '${ownerId}', 'project.update', 'project', 'ui', 'success', '2026-12-01 00:00:03'),
               ('a4', 'ws_other', NULL, 'project.create', 'project', 'ui', 'success', '2026-12-01 00:00:04');
    `);
  });

  it("read an organization's audit log newest first, by source and before a time, with the actor's name", async () => {
    const reader = createAuditLogReaderRepository(env);
    const all = await reader.list({ workspaceId: "ws_demo", source: null, before: null, limit: 50 });
    expect(all.map((row) => row.id)).toEqual(["a3", "a2", "a1"]);
    expect(all[0]).toMatchObject({ actorUserId: ownerId, actorName: expect.any(String), source: "ui" });
    expect(all[1]).toMatchObject({ actorUserId: null, actorName: null });
    const ui = await reader.list({ workspaceId: "ws_demo", source: "ui", before: "2026-12-01 00:00:03", limit: 50 });
    expect(ui.map((row) => row.id)).toEqual(["a1"]);
    expect(
      (await reader.list({ workspaceId: "ws_demo", source: null, before: null, limit: 1 })).map((r) => r.id),
    ).toEqual(["a3"]);
  });

  it("answer the audit log page through the use case, as before", async () => {
    const response = await call("/api/workspaces/ws_demo/audit-logs?source=ui&limit=1");
    expect(response.status).toBe(200);
    const body = (await response.json()) as { id: string }[];
    expect(body.map((row) => row.id)).toEqual(["a3"]);
  });

  it("find the organization of a project and of an invitation", async () => {
    const scopes = createAuditScopesRepository(env);
    expect(await scopes.workspaceOfProject("p1")).toBe("ws_demo");
    expect(await scopes.workspaceOfProject("nope")).toBeNull();
    expect(await scopes.workspaceOfInvitation("inv1")).toBe("ws_demo");
    expect(await scopes.workspaceOfInvitation("nope")).toBeNull();
  });

  it("list a project's events of one source without their payload", async () => {
    const events = createWebhookEventRepository(env);
    const event = (id: string, source: string, receivedAt: string) =>
      receiveWebhookEvent(
        {
          id,
          source,
          scope: "",
          externalId: id,
          projectId: "p1",
          endpointId: null,
          eventType: "push.received",
          payload: '{"secret":"code"}',
        },
        receivedAt,
      );
    await events.insertOnce(event("g1", "github", "2026-12-01T00:00:01.000Z"));
    await events.insertOnce(event("g2", "github", "2026-12-01T00:00:02.000Z"));
    await events.insertOnce(event("w1", "generic", "2026-12-01T00:00:03.000Z"));
    const listed = await events.listBySource("p1", "github", 20);
    expect(listed.map((row) => row.id)).toEqual(["g2", "g1"]);
    expect(Object.keys(listed[0]).sort()).toEqual(
      ["createdAt", "eventType", "id", "processedAt", "projectId", "source", "status"].sort(),
    );
    expect(await events.listBySource("p1", "github", 1)).toHaveLength(1);
  });

  it("find a user by id, a name never set reading as empty", async () => {
    const users = createD1UserRepository(env);
    expect(await users.findById(ownerId)).toMatchObject({ id: ownerId, email: owner });
    await db.exec(`INSERT INTO users (id, email, name) VALUES ('usr_nameless', 'n@example.com', NULL)`);
    expect(await users.findById("usr_nameless")).toEqual({ id: "usr_nameless", email: "n@example.com", name: "" });
    expect(await users.findById("nope")).toBeNull();
  });
});
