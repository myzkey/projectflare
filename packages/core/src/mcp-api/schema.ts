import { aiActivityKinds, aiActivityLimits, aiReportSchemaVersion, aiSessionStates } from "../domain/ai-activity";
import { notificationLimits } from "../domain/notification";
import { taskDescriptionExcerptLength } from "../domain/task-input";
import { searchLimits } from "../domain/task-query";

/**
 * The tools ProjectFlare exposes to AI agents over Remote MCP (see ../../../cloudflare/src/presentation/mcp).
 * `access` says whether a read-only token may call the tool; the project role each tool needs is the role of the
 * equivalent REST route, so MCP and the REST API share one set of authorization rules. A `report` tool is the one
 * thing a recording token (purpose `ai_activity`) may call, and only such a token (docs/ai-activity.md).
 */
export type McpToolDescriptor = {
  name: string;
  title: string;
  description: string;
  access: "read" | "write" | "report";
  requiredCapabilities: string[];
  inputSchema: Record<string, unknown>;
};

const id = { type: "string", minLength: 1 } as const;
const nullableDate = { type: ["string", "null"], description: "YYYY-MM-DD, or null to clear" } as const;

function object(properties: Record<string, unknown>, required: string[] = []) {
  return { type: "object", properties, required, additionalProperties: false };
}

const instant = { type: "string", description: "ISO 8601 with its zone, e.g. 2026-12-30T04:00:00Z" } as const;

export const projectFlareMcpTools: McpToolDescriptor[] = [
  {
    name: "projectflare.ai_activity.publish",
    title: "Report AI Activity",
    description: `Report an AI tool session's state to a project that shares AI Activity, optionally with a summary of a stretch of its work. Recording tokens only. Keep \`clientSessionId\`, \`sequence\` and \`activity.clientActivityId\` when retrying: a report not newer than the last applied sequence changes nothing, an activity sent again is stored once. Never send prompts, conversations, commands, file contents, diffs or paths. At most ${aiActivityLimits.reportBytes} bytes as JSON.`,
    access: "report",
    requiredCapabilities: ["ai_activity:write"],
    inputSchema: object(
      {
        schemaVersion: { type: "integer", enum: [aiReportSchemaVersion] },
        projectId: id,
        session: {
          type: "object",
          description: "clientSessionId, tool (e.g. claude_code), title?, state, sequence, startedAt",
          properties: {
            clientSessionId: { type: "string", maxLength: aiActivityLimits.clientIdLength },
            tool: { type: "string", maxLength: aiActivityLimits.toolLength },
            title: { type: ["string", "null"], maxLength: aiActivityLimits.sessionTitleLength },
            state: { type: "string", enum: [...aiSessionStates] },
            sequence: { type: "integer", minimum: 1, maximum: aiActivityLimits.maxSequence },
            startedAt: instant,
          },
          required: ["clientSessionId", "tool", "state", "sequence", "startedAt"],
          additionalProperties: false,
        },
        activity: {
          type: ["object", "null"],
          description: "clientActivityId, startedAt, endedAt, title, summary, outcome?, kind",
          properties: {
            clientActivityId: { type: "string", maxLength: aiActivityLimits.clientIdLength },
            startedAt: instant,
            endedAt: instant,
            title: { type: "string", maxLength: aiActivityLimits.activityTitleLength },
            summary: { type: "string", maxLength: aiActivityLimits.summaryLength },
            outcome: { type: ["string", "null"], maxLength: aiActivityLimits.outcomeLength },
            kind: { type: "string", enum: [...aiActivityKinds] },
          },
          required: ["clientActivityId", "startedAt", "endedAt", "title", "summary", "kind"],
          additionalProperties: false,
        },
      },
      ["schemaVersion", "projectId", "session"],
    ),
  },
  {
    name: "projectflare.projects.list",
    title: "List projects",
    description: "List the projects the token can open, optionally in one organization.",
    access: "read",
    requiredCapabilities: ["projects:read"],
    inputSchema: object({ workspaceId: { type: "string" } }),
  },
  {
    name: "projectflare.projects.get",
    title: "Get a project",
    description: "Get a project with its task statuses.",
    access: "read",
    requiredCapabilities: ["projects:read"],
    inputSchema: object({ projectId: id }, ["projectId"]),
  },
  {
    name: "projectflare.tasks.list",
    title: "Search tasks",
    description: `List or search a project's tasks. Filters combine with AND; \`query\` matches the title and description (A-Z ignore case). Each task carries the first ${taskDescriptionExcerptLength} characters of its description as \`description_excerpt\` (\`description\` is null): get the whole one with projectflare.tasks.get. At most \`limit\` tasks (default ${searchLimits.default}, at most ${searchLimits.max}): when \`hasMore\` is true, pass \`nextCursor\` as \`cursor\` for the next page.`,
    access: "read",
    requiredCapabilities: ["tasks:read"],
    inputSchema: object(
      {
        projectId: id,
        query: { type: "string" },
        status: { type: "string", description: "Status id" },
        assigneeUserId: { type: "string" },
        dueBefore: { type: "string", description: "YYYY-MM-DD" },
        limit: { type: "integer", minimum: 1, maximum: 200 },
        cursor: { type: "string", description: "nextCursor from the previous page" },
      },
      ["projectId"],
    ),
  },
  {
    name: "projectflare.tasks.get",
    title: "Get a task",
    description: "Get one task by id, with its whole description.",
    access: "read",
    requiredCapabilities: ["tasks:read"],
    inputSchema: object({ taskId: id }, ["taskId"]),
  },
  {
    name: "projectflare.tasks.create",
    title: "Create a task",
    description: "Create a task in a project.",
    access: "write",
    requiredCapabilities: ["tasks:write"],
    inputSchema: object(
      {
        projectId: id,
        title: { type: "string", minLength: 1 },
        description: { type: "string" },
        status: { type: "string" },
        priority: { type: "string", enum: ["low", "medium", "high", "urgent"] },
        assigneeUserId: { type: ["string", "null"] },
        startsOn: nullableDate,
        dueOn: nullableDate,
        parentTaskId: { type: "string" },
        tags: { type: "array", items: { type: "string" } },
      },
      ["projectId", "title"],
    ),
  },
  {
    name: "projectflare.tasks.update",
    title: "Update a task",
    description:
      "Change a task's title, description, priority, progress, dates or tags. Omitted fields keep their value. Pass expectedVersion (the task's version as read) to refuse the change if someone changed the task since (task_version_conflict).",
    access: "write",
    requiredCapabilities: ["tasks:write"],
    inputSchema: object(
      {
        taskId: id,
        title: { type: "string" },
        description: { type: "string" },
        priority: { type: "string", enum: ["low", "medium", "high", "urgent"] },
        progress: { type: "integer", minimum: 0, maximum: 100 },
        startsOn: nullableDate,
        dueOn: nullableDate,
        tags: { type: "array", items: { type: "string" } },
        expectedVersion: { type: "integer", minimum: 1 },
      },
      ["taskId"],
    ),
  },
  {
    name: "projectflare.tasks.set_status",
    title: "Change a task's status",
    description: "Move a task to another status (a status id from projectflare.projects.get).",
    access: "write",
    requiredCapabilities: ["tasks:write"],
    inputSchema: object({ taskId: id, status: id }, ["taskId", "status"]),
  },
  {
    name: "projectflare.tasks.assign",
    title: "Assign a task",
    description: "Set the assignee (a project member's user id), or null to unassign.",
    access: "write",
    requiredCapabilities: ["tasks:write"],
    inputSchema: object({ taskId: id, assigneeUserId: { type: ["string", "null"] } }, ["taskId", "assigneeUserId"]),
  },
  {
    name: "projectflare.tasks.set_due",
    title: "Set a task's due date",
    description: "Set or clear a task's due date.",
    access: "write",
    requiredCapabilities: ["tasks:write"],
    inputSchema: object({ taskId: id, dueOn: nullableDate }, ["taskId", "dueOn"]),
  },
  {
    name: "projectflare.comments.list",
    title: "List comments",
    description:
      "List a task's comments, newest first. At most `limit` comments (default 20, at most 50): when `hasMore` is true, pass `nextCursor` as `cursor` for the next page.",
    access: "read",
    requiredCapabilities: ["comments:read"],
    inputSchema: object(
      {
        taskId: id,
        limit: { type: "integer", minimum: 1, maximum: 50 },
        cursor: { type: "string", description: "nextCursor from the previous page" },
      },
      ["taskId"],
    ),
  },
  {
    name: "projectflare.comments.create",
    title: "Comment on a task",
    description: "Post a Markdown comment on a task.",
    access: "write",
    requiredCapabilities: ["comments:write"],
    inputSchema: object({ taskId: id, body: { type: "string", minLength: 1 } }, ["taskId", "body"]),
  },
  {
    name: "projectflare.wiki.list",
    title: "Search wiki pages",
    description:
      "List a project's wiki pages, each with an excerpt of its body; `query` matches titles and Markdown bodies (A-Z ignore case). At most `limit` pages (default 50): when `hasMore` is true, pass `nextCursor` as `cursor` for the next page.",
    access: "read",
    requiredCapabilities: ["wiki:read"],
    inputSchema: object(
      {
        projectId: id,
        query: { type: "string" },
        limit: { type: "integer", minimum: 1, maximum: 200 },
        cursor: { type: "string", description: "nextCursor from the previous page" },
      },
      ["projectId"],
    ),
  },
  {
    name: "projectflare.wiki.get",
    title: "Get a wiki page",
    description: "Get a wiki page with its Markdown body and revision.",
    access: "read",
    requiredCapabilities: ["wiki:read"],
    inputSchema: object({ pageId: id }, ["pageId"]),
  },
  {
    name: "projectflare.wiki.create",
    title: "Create a wiki page",
    description: "Create a Markdown wiki page in a project.",
    access: "write",
    requiredCapabilities: ["wiki:write"],
    inputSchema: object(
      { projectId: id, title: { type: "string", minLength: 1 }, bodyMarkdown: { type: "string" }, parentPageId: id },
      ["projectId", "title"],
    ),
  },
  {
    name: "projectflare.wiki.update",
    title: "Update a wiki page",
    description:
      "Replace a wiki page's title or Markdown body. Pass expectedRevision (from projectflare.wiki.get) to fail instead of overwriting someone else's newer edit.",
    access: "write",
    requiredCapabilities: ["wiki:write"],
    inputSchema: object(
      {
        pageId: id,
        title: { type: "string" },
        bodyMarkdown: { type: "string" },
        expectedRevision: { type: "integer" },
      },
      ["pageId"],
    ),
  },
  {
    name: "projectflare.dependencies.list",
    title: "List task dependencies",
    description: "List the dependencies of one task, or of every task in a project.",
    access: "read",
    requiredCapabilities: ["tasks:read"],
    inputSchema: object({ taskId: { type: "string" }, projectId: { type: "string" } }),
  },
  {
    name: "projectflare.notifications.send",
    title: "Send a notification",
    description: "Send a project notification through the project's notification channels (e.g. Slack).",
    access: "write",
    requiredCapabilities: ["notifications:write"],
    inputSchema: object(
      {
        projectId: id,
        title: { type: "string", minLength: 1, maxLength: notificationLimits.title },
        body: { type: "string", minLength: 1, maxLength: notificationLimits.body },
      },
      ["projectId", "title", "body"],
    ),
  },
];
