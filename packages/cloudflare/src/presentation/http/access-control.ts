import {
  accessPolicy,
  createRequestAccess as createCoreRequestAccess,
  type RequestAccess as CoreRequestAccess,
} from "@projectflare/core/application/usecases/access-policy";
import type { AccessOperation } from "@projectflare/core/domain/access-policy";
import type { TokenRestriction } from "@projectflare/core/domain/api-token";
import { notFound } from "@projectflare/core/domain/errors";
import { createAccessFacts } from "../../infrastructure/adapters";
import type { Env } from "../../infrastructure/cloudflare/env";
import type { AccessUser } from "../../infrastructure/cloudflare/identity/access-user";
import { bootstrapWorkspaceId } from "../../infrastructure/cloudflare/ids";

/** What the signed-in user may do (core's RequestAccess). Every /api route checks it before doing anything. */
export type RequestAccess = CoreRequestAccess<AccessUser>;

export function createRequestAccess(env: Env, user: AccessUser, token: TokenRestriction | null = null): RequestAccess {
  return createCoreRequestAccess(user, token, { members: createAccessFacts(env) });
}

/** Who may do what is core's (accessRequirements): the installation's organization is this deployment's. */
const policy = accessPolicy({ installationWorkspaceId: bootstrapWorkspaceId });

/**
 * Throws unless the user may do the operation on `target` (the id it names first), as the REST routes check it:
 * an empty id names nothing (404), as a route with an empty path part matches none.
 */
export async function authorizeOperation(access: RequestAccess, operation: AccessOperation, target?: string) {
  if (target === "") throw notFound();
  await policy.authorize(access, operation, target);
}

/**
 * Every /api route, as "METHOD /path/:param", and the operation it is (core's access policy says who may do it).
 * A route missing here is refused, so a new endpoint must say what it does; the worker's handlers are keyed by the
 * same strings (see `api-route.ts`). The operation applies to the route's first parameter. The first route that
 * matches wins, in this order.
 */
const rules = {
  "GET /api/me": "profile.read",
  "PATCH /api/me": "profile.update",
  "GET /api/plugins/catalog": "plugins.catalog",
  "GET /api/workspaces": "workspaces.list",
  "GET /api/workspaces/:workspaceId/api-tokens": "apiTokens.list",
  "POST /api/workspaces/:workspaceId/api-tokens": "apiTokens.create",
  "DELETE /api/api-tokens/:tokenId": "apiTokens.revoke",
  "GET /api/workspaces/:workspaceId/audit-logs": "auditLog.read",
  "GET /api/workspaces/:workspaceId/custom-emojis": "customEmojis.read",
  "POST /api/workspaces/:workspaceId/custom-emojis": "customEmojis.manage",
  "DELETE /api/workspaces/:workspaceId/custom-emojis/:emojiId": "customEmojis.manage",
  "GET /api/workspaces/:workspaceId/custom-emojis/:emojiId/image": "customEmojis.read",
  "GET /api/workspaces/:workspaceId/announcements": "announcements.read",
  "POST /api/workspaces/:workspaceId/announcements/read": "announcements.markRead",
  "POST /api/workspaces/:workspaceId/announcements": "announcements.manage",
  "DELETE /api/workspaces/:workspaceId/announcements/:announcementId": "announcements.manage",
  "GET /api/workspaces/:workspaceId/onboarding": "onboarding.read",
  "POST /api/workspaces/:workspaceId/onboarding/welcome": "onboarding.welcome",
  "POST /api/workspaces/:workspaceId/onboarding/complete": "onboarding.manage",
  "POST /api/workspaces/:workspaceId/onboarding/dismiss": "onboarding.manage",
  "DELETE /api/workspaces/:workspaceId/sample-project": "sampleProject.delete",
  "GET /api/system/diagnostics": "installation.manage",
  "GET /api/system/instance": "installation.manage",
  "PUT /api/system/state": "installation.manage",
  "GET /api/system/update": "installation.manage",
  "POST /api/system/update/check": "installation.manage",
  "POST /api/system/update": "installation.manage",
  "GET /api/system/version-report": "installation.manage",
  "PUT /api/system/version-report": "installation.manage",
  "POST /api/system/version-report/instance-id": "installation.manage",
  "POST /api/workspaces": "workspace.create",
  "GET /api/workspaces/:workspaceId": "workspace.read",
  "PATCH /api/workspaces/:workspaceId": "workspace.update",
  "GET /api/workspaces/:workspaceId/members": "members.read",
  "GET /api/workspaces/:workspaceId/members/:userId": "members.read",
  "PATCH /api/workspaces/:workspaceId/members/:userId": "members.manage",
  "DELETE /api/workspaces/:workspaceId/members/:userId": "members.manage",
  "POST /api/workspaces/:workspaceId/leave": "membership.leave",
  "GET /api/workspaces/:workspaceId/invitations": "invitations.read",
  "POST /api/workspaces/:workspaceId/invitations": "invitations.create",
  "POST /api/invitations/:invitationId/resend": "invitations.manageOwn",
  "DELETE /api/invitations/:invitationId": "invitations.manageOwn",
  "GET /api/invite/:token": "invitations.open",
  "POST /api/invite/:token/accept": "invitations.accept",
  "GET /api/workspaces/:workspaceId/plugins": "plugins.read",
  "POST /api/workspaces/:workspaceId/plugins": "plugins.manage",
  "PATCH /api/workspaces/:workspaceId/plugins/:pluginId": "plugins.manage",
  "GET /api/workspaces/:workspaceId/plugins/:pluginId/routes/:routeName": "plugins.useRoutes",
  "POST /api/workspaces/:workspaceId/plugins/:pluginId/routes/:routeName": "plugins.postToRoutes",
  "GET /api/workspaces/:workspaceId/projects": "workspace.projects.read",
  "GET /api/workspaces/:workspaceId/tasks": "workspace.tasks.read",
  "GET /api/workspaces/:workspaceId/task-figures": "workspace.tasks.read",
  // Before tasks/:key, which "by-key" (no task key) would otherwise match.
  "GET /api/workspaces/:workspaceId/tasks/by-key": "workspace.tasks.read",
  "GET /api/workspaces/:workspaceId/tasks/:key": "workspace.tasks.read",
  "GET /api/workspaces/:workspaceId/inbox": "inbox.read",
  "GET /api/workspaces/:workspaceId/inbox/unread-count": "inbox.read",
  "POST /api/workspaces/:workspaceId/inbox/read-all": "inbox.markAllRead",
  "PATCH /api/inbox/:notificationId": "inbox.mark",
  "POST /api/workspaces/:workspaceId/projects": "projects.create",
  "GET /api/workspaces/:workspaceId/github/repositories": "github.repositories.read",
  "POST /api/workspaces/:workspaceId/github/repositories": "github.manage",
  "DELETE /api/workspaces/:workspaceId/github/repositories/:repositoryId": "github.manage",
  "GET /api/workspaces/:workspaceId/github/webhook": "github.manage",
  "POST /api/workspaces/:workspaceId/github/webhook": "github.manage",
  "GET /api/projects": "projects.list",
  "GET /api/projects/:projectId": "project.read",
  "PATCH /api/projects/:projectId": "project.update",
  "GET /api/projects/:projectId/milestones": "project.planning.read",
  "POST /api/projects/:projectId/milestones": "project.planning.edit",
  "PATCH /api/projects/:projectId/milestones/:milestoneId": "project.planning.edit",
  "DELETE /api/projects/:projectId/milestones/:milestoneId": "project.planning.edit",
  "GET /api/projects/:projectId/categories": "project.planning.read",
  "POST /api/projects/:projectId/categories": "project.planning.edit",
  "PATCH /api/projects/:projectId/categories/:categoryId": "project.planning.edit",
  "DELETE /api/projects/:projectId/categories/:categoryId": "project.planning.edit",
  "GET /api/projects/:projectId/views": "views.read",
  "POST /api/projects/:projectId/views": "views.editOwn",
  "PUT /api/projects/:projectId/views/order": "views.editOwn",
  "PATCH /api/projects/:projectId/views/:viewId": "views.editOwn",
  "DELETE /api/projects/:projectId/views/:viewId": "views.editOwn",
  "GET /api/projects/:projectId/task-templates": "templates.read",
  "POST /api/projects/:projectId/task-templates": "templates.edit",
  "PUT /api/projects/:projectId/task-templates/order": "templates.edit",
  "PATCH /api/projects/:projectId/task-templates/:templateId": "templates.edit",
  "DELETE /api/projects/:projectId/task-templates/:templateId": "templates.edit",
  "POST /api/projects/:projectId/tasks/import": "tasks.import",
  "POST /api/projects/:projectId/tasks/import/finish": "tasks.import",
  "GET /api/projects/:projectId/recurrences": "recurrences.read",
  "POST /api/projects/:projectId/recurrences": "recurrences.edit",
  "PATCH /api/projects/:projectId/recurrences/:recurrenceId": "recurrences.edit",
  "DELETE /api/projects/:projectId/recurrences/:recurrenceId": "recurrences.edit",
  "POST /api/projects/:projectId/recurrences/:recurrenceId/pause": "recurrences.edit",
  "POST /api/projects/:projectId/recurrences/:recurrenceId/resume": "recurrences.edit",
  "GET /api/projects/:projectId/recurrences/:recurrenceId/runs": "recurrences.read",
  "POST /api/projects/:projectId/export": "project.export",
  "GET /api/projects/:projectId/export/rows": "project.export",
  "GET /api/projects/:projectId/members": "projectMembers.read",
  "POST /api/projects/:projectId/members": "projectMembers.manage",
  "PATCH /api/projects/:projectId/members/:userId": "projectMembers.manage",
  "DELETE /api/projects/:projectId/members/:userId": "projectMembers.manage",
  "GET /api/projects/:projectId/github/events": "github.events.read",
  "GET /api/projects/:projectId/webhook-endpoints": "project.integrations.manage",
  "GET /api/projects/:projectId/webhook-events": "project.integrations.manage",
  "POST /api/projects/:projectId/webhook-events/:eventId/retry": "project.integrations.manage",
  "POST /api/projects/:projectId/webhook-endpoints": "project.integrations.manage",
  "DELETE /api/projects/:projectId/webhook-endpoints/:endpointId": "project.integrations.manage",
  "GET /api/projects/:projectId/notification-channels": "project.integrations.manage",
  "POST /api/projects/:projectId/notification-channels": "project.integrations.manage",
  "DELETE /api/projects/:projectId/notification-channels/:channelId": "project.integrations.manage",
  "GET /api/projects/:projectId/notifications": "notifications.read",
  "POST /api/projects/:projectId/notifications": "notifications.send",
  "GET /api/projects/:projectId/tasks": "tasks.read",
  "POST /api/projects/:projectId/tasks": "tasks.edit",
  "PATCH /api/projects/:projectId/tasks": "tasks.edit",
  "GET /api/projects/:projectId/statuses": "statuses.read",
  "POST /api/projects/:projectId/statuses": "statuses.manage",
  "PATCH /api/projects/:projectId/statuses/:statusId": "statuses.manage",
  "GET /api/projects/:projectId/dependencies": "dependencies.read",
  "GET /api/projects/:projectId/metrics": "metrics.read",
  "GET /api/projects/:projectId/report": "metrics.read",
  "GET /api/projects/:projectId/ai-activity/settings": "aiActivity.settings.read",
  "GET /api/projects/:projectId/ai-activity/sessions": "aiActivity.read",
  "GET /api/projects/:projectId/ai-activity/sessions/:sessionId/activities": "aiActivity.read",
  "PUT /api/projects/:projectId/ai-activity/settings": "aiActivity.settings.manage",
  "DELETE /api/projects/:projectId/ai-activity/sessions/:sessionId": "aiActivity.delete",
  "DELETE /api/projects/:projectId/ai-activity/mine": "aiActivity.delete",
  "DELETE /api/projects/:projectId/ai-activity/sessions": "aiActivity.deleteAll",
  "PUT /api/projects/:projectId/ai-activity/activities/:activityId/tasks/:taskId": "aiActivity.link",
  "DELETE /api/projects/:projectId/ai-activity/activities/:activityId/tasks/:taskId": "aiActivity.link",
  // A task's linked AI activities: whoever reads the task, a viewer of its project, as the AI Activity page.
  "GET /api/tasks/:taskId/ai-activities": "task.read",
  "GET /api/projects/:projectId/automations": "automations.read",
  "POST /api/projects/:projectId/automations": "automations.manage",
  "PATCH /api/projects/:projectId/automations/:ruleId": "automations.manage",
  "DELETE /api/projects/:projectId/automations/:ruleId": "automations.manage",
  "GET /api/projects/:projectId/automation-runs": "automations.manage",
  "POST /api/projects/:projectId/automation-runs/:runId/retry": "automations.manage",
  "GET /api/projects/:projectId/wiki": "wiki.read",
  "GET /api/projects/:projectId/wiki/search": "wiki.read",
  "POST /api/projects/:projectId/wiki": "wiki.create",
  "GET /api/tasks/:taskId": "task.read",
  "PATCH /api/tasks/:taskId": "task.edit",
  "GET /api/tasks/:taskId/relatives": "task.read",
  "GET /api/tasks/:taskId/history": "task.read",
  "GET /api/tasks/:taskId/timeline": "task.read",
  "GET /api/tasks/:taskId/recurrence": "task.read",
  "GET /api/tasks/:taskId/dependencies": "task.read",
  "POST /api/tasks/:taskId/dependencies": "task.edit",
  "GET /api/tasks/:taskId/comments": "task.read",
  "POST /api/tasks/:taskId/comments": "task.edit",
  "PATCH /api/tasks/:taskId/comments/:commentId": "task.edit",
  // Anyone who may comment may react.
  "PUT /api/tasks/:taskId/comments/:commentId/reactions/:content": "task.edit",
  "DELETE /api/tasks/:taskId/comments/:commentId/reactions/:content": "task.edit",
  "GET /api/tasks/:taskId/attachments": "task.read",
  "POST /api/tasks/:taskId/attachments": "task.edit",
  "GET /api/wiki/:pageId": "wikiPage.read",
  "PATCH /api/wiki/:pageId": "wikiPage.edit",
  "PATCH /api/wiki/:pageId/parent": "wikiPage.edit",
  "GET /api/wiki/:pageId/revisions": "wikiPage.read",
  "GET /api/wiki/:pageId/revisions/:revisionId": "wikiPage.read",
  "POST /api/wiki/:pageId/revisions/:revisionId/restore": "wikiPage.edit",
  "GET /api/wiki/:pageId/attachments": "wikiPage.read",
  "POST /api/wiki/:pageId/attachments": "wikiPage.edit",
  "GET /api/attachments/:attachmentId/content": "attachment.read",
} satisfies Record<string, AccessOperation>;

export type ApiRoute = keyof typeof rules;

const compiled = Object.entries(rules).map(([route, operation]) => {
  const [method, pattern] = route.split(" ") as [string, string];
  const names = [...pattern.matchAll(/:(\w+)/g)].map((match) => match[1] as string);
  const regex = new RegExp(`^${pattern.replace(/:\w+/g, "([^/]+)")}$`);
  const check = (access: RequestAccess, values: string[]) => policy.authorize(access, operation, values[0]);
  return { route: route as ApiRoute, method, regex, names, operation, check };
});

/** A part of a path, decoded; one that is not valid encoding names nothing. */
export function decodePathPart(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    throw notFound();
  }
}

/** The route a request is for, with its parameters by name (decoded); null when no route matches. */
export function matchApiRoute(method: string, path: string) {
  for (const rule of compiled) {
    if (rule.method !== method) continue;
    const match = rule.regex.exec(path);
    if (!match) continue;
    const values = match.slice(1).map(decodePathPart);
    const params = Object.fromEntries(rule.names.map((name, index) => [name, values[index] as string]));
    return { route: rule.route, params, values, operation: rule.operation, check: rule.check };
  }
  return null;
}

/** Throws unless the user may call the route (a route with no rule is refused); returns the matched route. */
export async function authorizeApiRoute(method: string, path: string, access: RequestAccess) {
  const matched = matchApiRoute(method, path);
  if (!matched) throw notFound();
  await matched.check(access, matched.values);
  return matched;
}

export const apiRoutes = Object.keys(rules) as ApiRoute[];
