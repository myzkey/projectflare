/**
 * Runs MCP tools as the token's user. Each tool is authorized as the operation of its REST route (core's access
 * policy), then calls the same action as that route: MCP adds no business logic or permission rules of its own.
 */
import {
  listTaskStatusesUseCase,
  searchProjectTasksUseCase,
} from "@projectflare/core/application/usecases/manage-tasks";
import { searchWikiPagesUseCase } from "@projectflare/core/application/usecases/manage-wiki";
import { ApplicationError } from "@projectflare/core/domain/errors";
import { type McpToolDescriptor, mcpPage } from "@projectflare/core/mcp-api";
import type { AuditLog } from "@projectflare/core/ports/audit";
import { createTaskUseCasePorts, createWikiUseCasePorts } from "../../infrastructure/adapters";
import type { Env } from "../../infrastructure/cloudflare/env";
import type { AccessOperation } from "@projectflare/core/domain/access-policy";
import { authorizeOperation, type RequestAccess } from "../http/access-control";
import { presentWikiSearchResults } from "../wiki-presenter";
import {
  createTask,
  createTaskComment,
  createWikiPage,
  getProject,
  getWikiPage,
  listProjectDependencies,
  listProjects,
  listTaskComments,
  listTaskDependencies,
  notifyProject,
  updateTask,
  updateWikiPage,
} from "../actions";
import { asCallerError } from "../../infrastructure/database/constraint-errors";
import { presentTask, presentTasks, presentTaskStatuses } from "../task-presenter";

type Args = Record<string, unknown>;

const str = (args: Args, key: string) => (typeof args[key] === "string" ? (args[key] as string) : "");
const short = (value: string | null) => (value ? value.slice(0, 200) : null);

export type ToolCall = { env: Env; access: RequestAccess; audit: AuditLog; operationId: string };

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
        const task = await createTaskUseCasePorts(env).tasks.findById(taskId);
        if (!task) throw new ApplicationError("task_not_found", 404);
        return presentTask(task);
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
        return listTaskComments(env, taskId, { limit: Number(args.limit ?? 20), before: null });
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
      default:
        throw new ApplicationError("unknown_tool", 404);
    }
  };

  if (tool.access === "read") return run();
  // Every write is audited, refused or not, with the token that made it (refusals before this: auditRefusedWrite).
  try {
    const result = await run();
    await auditWrite(call, tool, args, "success", result);
    return result;
  } catch (caught) {
    // A write the database refused (a unique key, ...) is a 409/400, as the REST routes answer it.
    const error = asCallerError(caught);
    await auditWrite(call, tool, args, "failure", null, error);
    throw error;
  }
}

/**
 * A write tool's call refused before it ran: a write tool a read-only token (or any token while the instance is
 * read-only) may not call, or arguments that do not fit its schema. Recorded as a failed write, as a refusal while
 * running is; while the instance is read-only the audit log takes nothing (createD1AuditLog).
 */
export function auditRefusedWrite(
  call: ToolCall,
  tool: McpToolDescriptor,
  args: Args,
  code: string,
  status: number,
): Promise<void> {
  return auditWrite(call, tool, args, "failure", null, new ApplicationError(code, status));
}

async function auditWrite(
  call: ToolCall,
  tool: McpToolDescriptor,
  args: Args,
  outcome: "success" | "failure",
  result: unknown,
  error?: unknown,
) {
  const target = targetOf(tool.name, args, result);
  // A refused call's arguments were never checked: only the schema's own names, and nothing long, are kept.
  const known = (tool.inputSchema as { properties?: Record<string, unknown> }).properties ?? {};
  await call.audit.record({
    workspaceId: call.access.token?.workspaceId ?? null,
    projectId: short(str(args, "projectId")),
    actorUserId: call.access.user.id,
    actorType: "token",
    tokenId: call.access.token?.tokenId ?? null,
    source: "mcp",
    operationId: call.operationId,
    action: tool.name.replace(/^projectflare\./, ""),
    targetType: target.type,
    targetId: short(target.id),
    toolName: tool.name,
    outcome,
    metadata: {
      arguments: Object.keys(args).filter((key) => Object.hasOwn(known, key)),
      ...(error instanceof ApplicationError ? { error: short(error.code) } : error ? { error: "internal_error" } : {}),
    },
  });
}

function targetOf(name: string, args: Args, result: unknown): { type: string; id: string | null } {
  const resultId = result && typeof result === "object" && "id" in result ? String(result.id) : null;
  if (name.startsWith("projectflare.tasks.")) return { type: "task", id: str(args, "taskId") || resultId };
  if (name.startsWith("projectflare.comments.")) return { type: "task", id: str(args, "taskId") };
  if (name.startsWith("projectflare.wiki.")) return { type: "wiki_page", id: str(args, "pageId") || resultId };
  return { type: "project", id: str(args, "projectId") || null };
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
