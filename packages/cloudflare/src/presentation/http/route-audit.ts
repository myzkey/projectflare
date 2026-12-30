import { auditedWorkspaceUseCase } from "@projectflare/core/application/usecases/audit-log";
import { ApplicationError } from "@projectflare/core/domain/errors";
import { createAuditScopesRepository, createD1AuditLog, instanceStatePorts } from "../../infrastructure/adapters";
import { asCallerError } from "../../infrastructure/database/constraint-errors";
import { instanceWritableUseCase } from "@projectflare/core/application/usecases/manage-instance";
import type { Env } from "../../infrastructure/cloudflare/env";
import type { ApiRoute, RequestAccess } from "./access-control";

/** How a write is named in the audit log. */
export type AuditedWrite = {
  action: string;
  targetType: string;
  /** The route parameter that names the target; without it, the id in the answer. */
  target?: string;
  /**
   * Fields of the request's body worth keeping: roles and switches, never names, addresses, URLs or tokens. A pair is
   * the name recorded and the snake_case spelling the route's handler also accepts (read with `field`, as it is).
   */
  fields?: (string | [name: string, alias: string])[];
  /**
   * Everyday work, recorded only when an API token makes it (`/api/cli/`, MCP): the app's own changes of it are in the
   * tasks' and pages' history instead.
   */
  tokenOnly?: true;
};

/**
 * The one table of the writes that go into the organization's audit log, for every way in: who may do what, what is
 * connected, and what leaves in bulk, plus the everyday work an API token does. Reading is not recorded. The app's
 * routes record their entries (`withAudit`), `/api/cli/` its routes' (`withTokenAudit`), and an MCP write tool the
 * entry of its REST route (mcp-executor.ts), named after the tool. API tokens, announcements, onboarding and system
 * updates record themselves, in their use cases.
 */
export const auditedWrites: Partial<Record<ApiRoute, AuditedWrite>> = {
  "POST /api/workspaces": { action: "workspace.create", targetType: "workspace" },
  "PATCH /api/workspaces/:workspaceId": {
    action: "workspace.update",
    targetType: "workspace",
    target: "workspaceId",
  },
  "PATCH /api/workspaces/:workspaceId/members/:userId": {
    action: "member.change_role",
    targetType: "user",
    target: "userId",
    fields: ["role"],
  },
  "DELETE /api/workspaces/:workspaceId/members/:userId": {
    action: "member.remove",
    targetType: "user",
    target: "userId",
  },
  "POST /api/workspaces/:workspaceId/leave": {
    action: "member.leave",
    targetType: "workspace",
    target: "workspaceId",
  },
  "POST /api/workspaces/:workspaceId/invitations": {
    action: "invitation.create",
    targetType: "invitation",
    fields: ["role", "projectId", "projectRole"],
  },
  "POST /api/invitations/:invitationId/resend": {
    action: "invitation.resend",
    targetType: "invitation",
    target: "invitationId",
  },
  "DELETE /api/invitations/:invitationId": {
    action: "invitation.revoke",
    targetType: "invitation",
    target: "invitationId",
  },
  "POST /api/workspaces/:workspaceId/plugins": { action: "plugin.install", targetType: "plugin" },
  "PATCH /api/workspaces/:workspaceId/plugins/:pluginId": {
    action: "plugin.update",
    targetType: "plugin",
    target: "pluginId",
    fields: ["enabled"],
  },
  "POST /api/workspaces/:workspaceId/github/repositories": {
    action: "github_repository.link",
    targetType: "github_repository",
    fields: [["projectId", "project_id"]],
  },
  "DELETE /api/workspaces/:workspaceId/github/repositories/:repositoryId": {
    action: "github_repository.delete",
    targetType: "github_repository",
    target: "repositoryId",
  },
  "POST /api/workspaces/:workspaceId/github/webhook": {
    action: "github_webhook.rotate_secret",
    targetType: "github_integration",
  },
  "POST /api/workspaces/:workspaceId/projects": { action: "project.create", targetType: "project" },
  "PATCH /api/projects/:projectId": { action: "project.update", targetType: "project", target: "projectId" },
  // Sharing AI Activity, on or off: what the project's people's clients may send from then on.
  "PUT /api/projects/:projectId/ai-activity/settings": {
    action: "ai_activity.sharing.update",
    targetType: "project",
    target: "projectId",
    fields: ["enabled"],
  },
  // Deleting AI Activity: which session, or whose, never what it said.
  "DELETE /api/projects/:projectId/ai-activity/sessions/:sessionId": {
    action: "ai_activity.session.delete",
    targetType: "ai_session",
    target: "sessionId",
  },
  "DELETE /api/projects/:projectId/ai-activity/mine": {
    action: "ai_activity.sessions.delete_own",
    targetType: "project",
    target: "projectId",
  },
  "DELETE /api/projects/:projectId/ai-activity/sessions": {
    action: "ai_activity.sessions.delete_all",
    targetType: "project",
    target: "projectId",
  },
  "POST /api/projects/:projectId/members": {
    action: "project_member.add",
    targetType: "user",
    fields: ["userId", "role"],
  },
  "PATCH /api/projects/:projectId/members/:userId": {
    action: "project_member.change_role",
    targetType: "user",
    target: "userId",
    fields: ["role"],
  },
  "DELETE /api/projects/:projectId/members/:userId": {
    action: "project_member.remove",
    targetType: "user",
    target: "userId",
  },
  "POST /api/projects/:projectId/webhook-endpoints": {
    action: "webhook_endpoint.create",
    targetType: "webhook_endpoint",
  },
  "DELETE /api/projects/:projectId/webhook-endpoints/:endpointId": {
    action: "webhook_endpoint.delete",
    targetType: "webhook_endpoint",
    target: "endpointId",
  },
  "POST /api/projects/:projectId/notification-channels": {
    action: "notification_channel.create",
    targetType: "notification_channel",
    fields: [["channelType", "channel_type"]],
  },
  "DELETE /api/projects/:projectId/notification-channels/:channelId": {
    action: "notification_channel.delete",
    targetType: "notification_channel",
    target: "channelId",
  },
  "POST /api/projects/:projectId/automations": { action: "automation.create", targetType: "automation_rule" },
  "PATCH /api/projects/:projectId/automations/:ruleId": {
    action: "automation.update",
    targetType: "automation_rule",
    target: "ruleId",
    fields: ["enabled"],
  },
  "DELETE /api/projects/:projectId/automations/:ruleId": {
    action: "automation.delete",
    targetType: "automation_rule",
    target: "ruleId",
  },
  // Recurring tasks: what makes tasks on its own is recorded; each task made is in the tasks' history.
  "POST /api/projects/:projectId/recurrences": {
    action: "recurrence.create",
    targetType: "recurrence",
    fields: ["templateId", "timezone"],
  },
  "PATCH /api/projects/:projectId/recurrences/:recurrenceId": {
    action: "recurrence.update",
    targetType: "recurrence",
    target: "recurrenceId",
  },
  "DELETE /api/projects/:projectId/recurrences/:recurrenceId": {
    action: "recurrence.delete",
    targetType: "recurrence",
    target: "recurrenceId",
  },
  "POST /api/projects/:projectId/recurrences/:recurrenceId/pause": {
    action: "recurrence.pause",
    targetType: "recurrence",
    target: "recurrenceId",
  },
  "POST /api/projects/:projectId/recurrences/:recurrenceId/resume": {
    action: "recurrence.resume",
    targetType: "recurrence",
    target: "recurrenceId",
  },
  // The first request of an export; its rows come in many more, which are not recorded. A POST, so that a page or
  // an image in Markdown cannot make a member's browser start one (and write this entry in their name).
  "POST /api/projects/:projectId/export": { action: "project.export", targetType: "project", target: "projectId" },
  // With an API token only. The CLI names each as the MCP tool that makes the same change.
  "POST /api/projects/:projectId/tasks": { action: "tasks.create", targetType: "task", tokenOnly: true },
  "PATCH /api/tasks/:taskId": { action: "tasks.update", targetType: "task", target: "taskId", tokenOnly: true },
  "POST /api/tasks/:taskId/comments": {
    action: "comments.create",
    targetType: "task",
    target: "taskId",
    tokenOnly: true,
  },
  "POST /api/projects/:projectId/wiki": { action: "wiki.create", targetType: "wiki_page", tokenOnly: true },
  "PATCH /api/wiki/:pageId": { action: "wiki.update", targetType: "wiki_page", target: "pageId", tokenOnly: true },
  "POST /api/projects/:projectId/notifications": {
    action: "notifications.send",
    targetType: "project",
    target: "projectId",
    tokenOnly: true,
  },
};

type Call = {
  env: Env;
  request: Request;
  access: RequestAccess;
  route: ApiRoute;
  params: Record<string, string>;
};

/**
 * Runs a route (its access check included) and records it when it is one of the above, refused or not. A refusal is
 * recorded only for members of the organization, so that strangers cannot write into its log. Nothing is recorded
 * while the instance is read-only (docs/limits.md): changes are refused then, and a backup's counts must not move.
 */
export async function withAudit(call: Call, run: () => Promise<Response>): Promise<Response> {
  const rule = auditedWrites[call.route];
  if (!rule || rule.tokenOnly) return run();
  const scopes = createAuditScopesRepository(call.env);
  const input = rule.fields ? await jsonOf(call.request) : {};
  // Looked up first: what is being deleted is gone afterwards.
  const workspaceId = await auditedWorkspaceUseCase(call.params, scopes);
  return auditing(run, async ({ outcome, result, error }) => {
    const workspace = workspaceId ?? short(result.id);
    if (!workspace || !(await instanceWritableUseCase(instanceStatePorts(call.env)))) return;
    if (outcome === "failure" && !(await call.access.workspaceRole(workspace))) return;
    const invitation = result.invitation as { id?: unknown } | null | undefined;
    await createD1AuditLog(call.env).record({
      workspaceId: workspace,
      projectId: call.params.projectId ?? null,
      actorUserId: call.access.user.id,
      actorType: "user",
      source: "ui",
      operationId: crypto.randomUUID(),
      action: rule.action,
      targetType: rule.targetType,
      targetId: rule.target
        ? call.params[rule.target]
        : (short(result.id) ?? short(invitation?.id) ?? short(input.userId)),
      outcome,
      metadata: {
        ...Object.fromEntries((rule.fields ?? []).flatMap((field) => fieldOf(input, field))),
        ...(error ? { error } : {}),
      },
    });
  });
}

/**
 * Runs a `/api/cli/` route and records it when it is a write of the table, refused or not, with the token that made
 * it (as MCP writes are): only the names of the body's fields, never their values. While the instance is read-only
 * the audit log takes nothing (createD1AuditLog).
 */
export async function withTokenAudit(
  call: Call & { operationId: string },
  run: () => Promise<Response>,
): Promise<Response> {
  const write = auditedWrites[call.route];
  if (!write) return run();
  const fields = await bodyFields(call.request);
  return auditing(run, ({ outcome, result, error }) =>
    createD1AuditLog(call.env).record({
      ...tokenActor(call.access, "cli", call.operationId),
      projectId: short(call.params.projectId),
      action: write.action,
      targetType: write.targetType,
      targetId: short(write.target ? call.params[write.target] : result.id),
      outcome,
      metadata: { fields, ...(error ? { error: short(error) } : {}) },
    }),
  );
}

/** How an audited write ended: its answer's JSON object (none when it threw), and the error code of a refusal. */
export type AuditedOutcome = { outcome: "success" | "failure"; result: Record<string, unknown>; error?: string };

/**
 * Runs a write and records how it ended, refused or not, for every way in. A route's answer is a success when it is
 * 2xx, with its `error` code otherwise; a thrown error is a failure with its code, a write the database refused (a
 * unique key, ...) is audited and answered as a 409/400 (constraint-errors.ts), anything else is `internal_error`.
 */
export async function auditing<T>(run: () => Promise<T>, record: (ended: AuditedOutcome) => Promise<void>): Promise<T> {
  try {
    const value = await run();
    if (value instanceof Response) {
      const result = await jsonOf(value);
      await record(
        value.ok ? { outcome: "success", result } : { outcome: "failure", result, error: String(result.error) },
      );
    } else {
      await record({ outcome: "success", result: objectOf(value) });
    }
    return value;
  } catch (caught) {
    const error = asCallerError(caught);
    await record({
      outcome: "failure",
      result: {},
      error: error instanceof ApplicationError ? error.code : "internal_error",
    });
    throw error;
  }
}

/** Who made a change with an API token, as the audit log names them (`/api/cli/`, MCP). */
export function tokenActor(access: RequestAccess, source: "cli" | "mcp", operationId: string) {
  return {
    workspaceId: access.token?.workspaceId ?? null,
    actorUserId: access.user.id,
    actorType: "token" as const,
    tokenId: access.token?.tokenId ?? null,
    source,
    operationId,
  };
}

/** The names of the body's fields, never their values: only plain names, at most 50 of them. */
async function bodyFields(request: Request): Promise<string[]> {
  const body = await jsonOf(request);
  return Object.keys(body)
    .filter((key) => /^[A-Za-z_][A-Za-z0-9_]{0,63}$/.test(key))
    .slice(0, 50);
}

/** The JSON object in a request or answer, which can still be read afterwards; anything else reads as no fields. */
async function jsonOf(message: Request | Response): Promise<Record<string, unknown>> {
  return objectOf(
    await message
      .clone()
      .json()
      .catch(() => null),
  );
}

const objectOf = (value: unknown) =>
  value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : {};

/**
 * A field as its handler reads it (`field` in request-body.ts): the recorded name when it is sent, else the other
 * spelling; nothing when neither is sent.
 */
function fieldOf(input: Record<string, unknown>, field: string | [string, string]): [string, unknown][] {
  const [name, alias] = typeof field === "string" ? [field, null] : field;
  const sent = Object.hasOwn(input, name) ? name : alias !== null && Object.hasOwn(input, alias) ? alias : null;
  return sent === null ? [] : [[name, scalar(input[sent])]];
}

/** A text value as the audit log keeps it: at most 200 characters; anything else, or an empty text, is null. */
export const short = (value: unknown) => (typeof value === "string" && value ? value.slice(0, 200) : null);
const scalar = (value: unknown) => (typeof value === "boolean" ? value : short(value));
