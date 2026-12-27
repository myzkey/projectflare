import { ApplicationError } from "@projectflare/core/domain/errors";
import { createD1AuditLog } from "../../infrastructure/database/repositories/audit-log-repository";
import { database, hasDatabase } from "../../infrastructure/database/database";
import { asCallerError } from "../../infrastructure/database/constraint-errors";
import { instanceStatePorts } from "../../infrastructure/database/repositories/instance-settings-repository";
import { instanceWritableUseCase } from "@projectflare/core/application/usecases/manage-instance";
import type { Env } from "../../infrastructure/cloudflare/env";
import type { ApiRoute, RequestAccess } from "./access-control";

type AuditedRoute = {
  action: string;
  targetType: string;
  /** The route parameter that names the target; without it, the id in the answer. */
  target?: string;
  /** Fields of the request's body worth keeping: roles and switches, never names, addresses, URLs or tokens. */
  fields?: string[];
};

/**
 * The changes that go into the organization's audit log: who may do what, what is connected, and what leaves in
 * bulk. Everyday work is in the tasks' own history, and reading is not recorded. API tokens, announcements,
 * onboarding, system updates and MCP writes record themselves.
 */
const audited: Partial<Record<ApiRoute, AuditedRoute>> = {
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
    fields: ["projectId"],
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
    fields: ["channelType"],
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
  const rule = audited[call.route];
  if (!rule || !hasDatabase(call.env)) return run();
  const input = rule.fields ? await jsonOf(call.request) : {};
  // Looked up first: what is being deleted is gone afterwards.
  const workspaceId = await workspaceOf(call);
  const record = async (outcome: "success" | "failure", result: Record<string, unknown>, error?: string) => {
    const workspace = workspaceId ?? text(result.id);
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
        : (text(result.id) ?? text(invitation?.id) ?? text(input.userId)),
      outcome,
      metadata: {
        ...Object.fromEntries(
          (rule.fields ?? []).flatMap((name) => (name in input ? [[name, scalar(input[name])]] : [])),
        ),
        ...(error ? { error } : {}),
      },
    });
  };
  try {
    const response = await run();
    const result = await jsonOf(response);
    await record(response.ok ? "success" : "failure", result, response.ok ? undefined : String(result.error));
    return response;
  } catch (caught) {
    // A write the database refused (a unique key, ...): audited and answered as a 409/400 (constraint-errors.ts).
    const error = asCallerError(caught);
    await record("failure", {}, error instanceof ApplicationError ? error.code : "internal_error");
    throw error;
  }
}

/** The JSON object in a request or answer, which can still be read afterwards; anything else reads as no fields. */
async function jsonOf(message: Request | Response): Promise<Record<string, unknown>> {
  const value: unknown = await message
    .clone()
    .json()
    .catch(() => null);
  return value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : {};
}

const text = (value: unknown) => (typeof value === "string" && value ? value.slice(0, 200) : null);
const scalar = (value: unknown) => (typeof value === "boolean" ? value : text(value));

async function workspaceOf({ env, params }: Call): Promise<string | null> {
  if (params.workspaceId) return params.workspaceId;
  const { db } = database(env);
  const row = params.projectId
    ? await db.selectFrom("projects").select("workspace_id").where("id", "=", params.projectId).executeTakeFirst()
    : params.invitationId
      ? await db
          .selectFrom("workspace_invitations")
          .select("workspace_id")
          .where("id", "=", params.invitationId)
          .executeTakeFirst()
      : null;
  return row?.workspace_id ?? null;
}
