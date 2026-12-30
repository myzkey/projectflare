/**
 * Runs MCP tools as the token's user. Each tool is authorized as the operation of its REST route (core's access
 * policy), then calls the same action as that route: MCP adds no business logic or permission rules of its own.
 */
import {
  listTaskStatusesUseCase,
  searchProjectTasksUseCase,
} from "@projectflare/core/application/usecases/manage-tasks";
import { pageTaskCommentsUseCase } from "@projectflare/core/application/usecases/manage-task-collaboration";
import { searchWikiPagesUseCase } from "@projectflare/core/application/usecases/manage-wiki";
import { ApplicationError } from "@projectflare/core/domain/errors";
import { type McpToolDescriptor, mcpPage } from "@projectflare/core/mcp-api";
import type { AuditLog } from "@projectflare/core/ports/audit";
import { publishAiActivityReportUseCase } from "@projectflare/core/application/usecases/record-ai-activity";
import { limitRateFor } from "../http/request-guards";
import {
  createAiActivityPublishPorts,
  createTaskCollaborationUseCasePorts,
  createTaskUseCasePorts,
  createWikiUseCasePorts,
} from "../../infrastructure/adapters";
import type { Env } from "../../infrastructure/cloudflare/env";
import type { AccessOperation } from "@projectflare/core/domain/access-policy";
import { type ApiRoute, authorizeOperation, type RequestAccess } from "../http/access-control";
import { type AuditedOutcome, auditedWrites, auditing, short, tokenActor } from "../http/route-audit";
import { presentWikiSearchResults } from "../wiki-presenter";
import {
  createTask,
  createTaskComment,
  createWikiPage,
  getProject,
  getTask,
  getWikiPage,
  listProjectDependencies,
  listProjects,
  listTaskDependencies,
  notifyProject,
  updateTask,
  updateWikiPage,
} from "../actions";
import { presentTaskComments } from "../task-collaboration-presenter";
import { presentTasks, presentTaskStatuses } from "../task-presenter";

type Args = Record<string, unknown>;

const str = (args: Args, key: string) => (typeof args[key] === "string" ? (args[key] as string) : "");

export type ToolCall = { env: Env; access: RequestAccess; audit: AuditLog; host: string; operationId: string };

export async function executeMcpTool(tool: McpToolDescriptor, args: Args, call: ToolCall): Promise<unknown> {
  const { env, access } = call;
  const authorize = (operation: AccessOperation, target?: string) => authorizeOperation(access, operation, target);
  const run = async () => {
    switch (tool.name) {
      case "projectflare.projects.list": {
        await authorize("projects.list");
        return listProjects(env, access, str(args, "workspaceId") || undefined);
      }
      case "projectflare.projects.get": {
        const projectId = str(args, "projectId");
        await authorize("project.read", projectId);
        const [project, statuses] = await Promise.all([
          getProject(env, access, projectId),
          listTaskStatusesUseCase(projectId, createTaskUseCasePorts(env)),
        ]);
        return { ...project, statuses: presentTaskStatuses(statuses) };
      }
      case "projectflare.tasks.list": {
        const projectId = str(args, "projectId");
        await authorize("tasks.read", projectId);
        const page = await searchProjectTasksUseCase(projectId, args, createTaskUseCasePorts(env));
        return mcpPage({ ...page, items: presentTasks(page.items) });
      }
      case "projectflare.tasks.get": {
        const taskId = str(args, "taskId");
        await authorize("task.read", taskId);
        return getTask(env, taskId);
      }
      case "projectflare.tasks.create": {
        const projectId = str(args, "projectId");
        await authorize("tasks.edit", projectId);
        const { projectId: _projectId, ...body } = args;
        return createTask(env, projectId, { ...body, source: "mcp" }, mcpContext(call));
      }
      case "projectflare.tasks.update":
      case "projectflare.tasks.set_status":
      case "projectflare.tasks.assign":
      case "projectflare.tasks.set_due": {
        const taskId = str(args, "taskId");
        await authorize("task.edit", taskId);
        const { taskId: _taskId, ...patch } = args;
        return updateTask(env, taskId, patch, mcpContext(call));
      }
      case "projectflare.comments.list": {
        const taskId = str(args, "taskId");
        await authorize("task.read", taskId);
        const page = await pageTaskCommentsUseCase(
          { taskId, limit: args.limit, cursor: args.cursor },
          createTaskCollaborationUseCasePorts(env),
        );
        return mcpPage({ ...page, items: presentTaskComments(page.items) });
      }
      case "projectflare.comments.create": {
        const taskId = str(args, "taskId");
        await authorize("task.edit", taskId);
        return createTaskComment(env, access.user, taskId, { body: args.body });
      }
      case "projectflare.wiki.list": {
        const projectId = str(args, "projectId");
        await authorize("wiki.read", projectId);
        const page = await searchWikiPagesUseCase(projectId, args, createWikiUseCasePorts(env));
        return mcpPage({ ...page, items: presentWikiSearchResults(page.items) });
      }
      case "projectflare.wiki.get": {
        const pageId = str(args, "pageId");
        await authorize("wikiPage.read", pageId);
        const page = await getWikiPage(env, pageId);
        if (!page) throw new ApplicationError("wiki_page_not_found", 404);
        return page;
      }
      case "projectflare.wiki.create": {
        const projectId = str(args, "projectId");
        await authorize("wiki.create", projectId);
        return createWikiPage(env, access.user, projectId, args);
      }
      case "projectflare.wiki.update": {
        const pageId = str(args, "pageId");
        await authorize("wikiPage.edit", pageId);
        return updateWikiPage(env, access.user, pageId, args);
      }
      case "projectflare.dependencies.list": {
        const taskId = str(args, "taskId");
        const projectId = str(args, "projectId");
        if (taskId) {
          await authorize("task.read", taskId);
          return listTaskDependencies(env, taskId);
        }
        if (!projectId) throw new ApplicationError("task_id_or_project_id_required", 400);
        await authorize("dependencies.read", projectId);
        return listProjectDependencies(env, projectId);
      }
      case "projectflare.notifications.send": {
        const projectId = str(args, "projectId");
        await authorize("notifications.send", projectId);
        await notifyProject(env, projectId, { title: args.title, body: args.body, source: "mcp" });
        return { sent: true };
      }
      case "projectflare.ai_activity.publish": {
        const projectId = str(args, "projectId");
        await authorize("aiActivity.report", projectId);
        // Past the caller's own limit, a project's clients together are limited too (docs/limits.md).
        await limitRateFor(env, `${call.host}:ai_activity:${projectId}`);
        return publishAiActivityReportUseCase(
          { projectId, actorUserId: access.user.id, report: args },
          createAiActivityPublishPorts(env),
        );
      }
      default:
        throw new ApplicationError("unknown_tool", 404);
    }
  };

  // A report is no change an organization audits: clients send one every few minutes (docs/ai-activity.md).
  if (tool.access !== "write") return run();
  // Every write is audited, refused or not, with the token that made it (refusals before this: auditRefusedWrite).
  return auditing(run, (ended) => auditWrite(call, tool, args, ended));
}

/**
 * A write tool's call refused before it ran: a write tool a read-only token (or any token while the instance is
 * read-only) may not call, or arguments that do not fit its schema. Recorded as a failed write, as a refusal while
 * running is; while the instance is read-only the audit log takes nothing (createD1AuditLog).
 */
export function auditRefusedWrite(call: ToolCall, tool: McpToolDescriptor, args: Args, code: string): Promise<void> {
  return auditWrite(call, tool, args, { outcome: "failure", result: {}, error: code });
}

/** Each write tool's REST route: the tool is audited with that route's entry (route-audit.ts), named as the tool. */
export const writeToolRoutes: Record<string, ApiRoute> = {
  "projectflare.tasks.create": "POST /api/projects/:projectId/tasks",
  "projectflare.tasks.update": "PATCH /api/tasks/:taskId",
  "projectflare.tasks.set_status": "PATCH /api/tasks/:taskId",
  "projectflare.tasks.assign": "PATCH /api/tasks/:taskId",
  "projectflare.tasks.set_due": "PATCH /api/tasks/:taskId",
  "projectflare.comments.create": "POST /api/tasks/:taskId/comments",
  "projectflare.wiki.create": "POST /api/projects/:projectId/wiki",
  "projectflare.wiki.update": "PATCH /api/wiki/:pageId",
  "projectflare.notifications.send": "POST /api/projects/:projectId/notifications",
};

function auditWrite(call: ToolCall, tool: McpToolDescriptor, args: Args, ended: AuditedOutcome) {
  const route = writeToolRoutes[tool.name];
  const write = route ? auditedWrites[route] : undefined;
  if (!write) throw new Error(`MCP write tool without an audit entry: ${tool.name}`);
  const { outcome, result, error } = ended;
  // The tool's arguments name what its route's path names; a new one is the answer's id.
  const resultId = "id" in result ? String(result.id) : null;
  // A refused call's arguments were never checked: only the schema's own names, and nothing long, are kept.
  const known = (tool.inputSchema as { properties?: Record<string, unknown> }).properties ?? {};
  return call.audit.record({
    ...tokenActor(call.access, "mcp", call.operationId),
    projectId: short(str(args, "projectId")),
    action: tool.name.replace(/^projectflare\./, ""),
    targetType: write.targetType,
    targetId: short((write.target ? str(args, write.target) : "") || resultId),
    toolName: tool.name,
    outcome,
    metadata: {
      arguments: Object.keys(args).filter((key) => Object.hasOwn(known, key)),
      ...(error ? { error: short(error) } : {}),
    },
  });
}

/** Changes made by an agent: recorded under the token's user, with the MCP call's operation id. */
function mcpContext(call: ToolCall) {
  return {
    actorUserId: call.access.user.id,
    actorType: "token" as const,
    source: "mcp" as const,
    operationId: call.operationId,
    automationDepth: 0,
  };
}
