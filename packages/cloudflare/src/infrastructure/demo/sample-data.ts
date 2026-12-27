import type { GitHubRepository } from "@projectflare/core/domain/github";
import type { Project, Workspace } from "@projectflare/core/domain/project";
import { defaultTaskStatuses, type Task } from "@projectflare/core/domain/task";
import type { TaskComment, TaskDependency } from "@projectflare/core/domain/task-collaboration";
import { parseCalendarDate, parseHttpUrl } from "@projectflare/core/domain/values";
import type { WebhookEndpoint } from "@projectflare/core/domain/webhook";
import type { WikiPage, WikiRevision } from "@projectflare/core/domain/wiki";

/**
 * The demo's sample data (no database): an organization with one project, its tasks, a comment, dependencies, a wiki
 * page, a GitHub repository and a webhook endpoint. Served by the demo's adapters (demo-adapters.ts).
 */

export function demoWorkspaces(): Workspace[] {
  return [
    {
      id: "ws_demo",
      name: "ProjectFlare Demo",
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    },
  ];
}

export function demoProjects(): Project[] {
  return [
    {
      id: "prj_launch",
      workspaceId: "ws_demo",
      workspaceName: "ProjectFlare Demo",
      name: "Cloudflare Native MVP",
      slug: "cloudflare-mvp",
      key: "CNM",
      description: "Tasks, gantt, wiki, webhooks, and Access-backed users.",
      status: "active",
      startsOn: day("2026-06-01"),
      dueOn: day("2026-07-15"),
      githubRepositoryUrl: parseHttpUrl("https://github.com/example/projectflare", { field: "sample" }),
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    },
  ];
}

/**
 * The sample tasks, numbered in their project (CNM-1, CNM-2, ...), with the flags of their status among the statuses a
 * project starts with, as a task list joins them (so the done sample is not open: core `isOpenTask`).
 */
export function demoTasks(): Task[] {
  const statuses = defaultTaskStatuses();
  return sampleTasks().map((task, index) => {
    const status = statuses.find((candidate) => candidate.id === task.status);
    return {
      ...task,
      statusIsDone: status ? status.isDone : null,
      statusIsArchived: status ? status.isArchived : null,
      number: index + 1,
      taskKey: `CNM-${index + 1}`,
    };
  });
}

/** A sample's date, as a request's would be read. */
const day = (value: string) => parseCalendarDate(value, { field: "sample" });

function sampleTasks(): Task[] {
  const now = new Date().toISOString();
  return [
    {
      id: "tsk_schema",
      projectId: "prj_launch",
      title: "Design D1 schema",
      description: "Model the core project OS entities.",
      status: "done",
      priority: "high",
      assigneeUserId: "usr_engineer",
      assigneeName: "Platform Engineer",
      parentTaskId: null,
      categoryId: "cat_platform",
      categoryName: "Platform",
      categoryColor: "#2563eb",
      milestoneId: "ms_mvp",
      milestoneName: "MVP",
      milestoneDueOn: day("2026-07-15"),
      tags: ["schema", "cloudflare"],
      startsOn: day("2026-06-01"),
      dueOn: day("2026-06-05"),
      progress: 100,
      source: "seed",
      externalUrl: null,
      githubIssueUrl: null,
      backlogIssueUrl: null,
      createdAt: now,
      updatedAt: now,
    },
    {
      id: "tsk_ui",
      projectId: "prj_launch",
      title: "Build project command center",
      description: "Dense scanning surface for task and schedule work.",
      status: "in_progress",
      priority: "high",
      assigneeUserId: "usr_pm",
      assigneeName: "Project Manager",
      parentTaskId: "tsk_schema",
      categoryId: "cat_product",
      categoryName: "Product",
      categoryColor: "#16a34a",
      milestoneId: "ms_mvp",
      milestoneName: "MVP",
      milestoneDueOn: day("2026-07-15"),
      tags: ["ui", "react"],
      startsOn: day("2026-06-04"),
      dueOn: day("2026-06-20"),
      progress: 55,
      source: "seed",
      externalUrl: null,
      githubIssueUrl: null,
      backlogIssueUrl: null,
      createdAt: now,
      updatedAt: now,
    },
    {
      id: "tsk_webhooks",
      projectId: "prj_launch",
      title: "Accept generic webhook tasks",
      description: "Turn JSON payloads into triage tasks.",
      status: "todo",
      priority: "medium",
      assigneeUserId: "usr_engineer",
      assigneeName: "Platform Engineer",
      parentTaskId: "tsk_ui",
      categoryId: "cat_integrations",
      categoryName: "Integrations",
      categoryColor: "#9333ea",
      milestoneId: "ms_integrations",
      milestoneName: "Integrations",
      milestoneDueOn: day("2026-07-01"),
      tags: ["webhook", "automation"],
      startsOn: day("2026-06-18"),
      dueOn: day("2026-06-28"),
      progress: 10,
      source: "seed",
      externalUrl: null,
      githubIssueUrl: null,
      backlogIssueUrl: null,
      createdAt: now,
      updatedAt: now,
    },
  ];
}

export function demoComments(taskId: string): TaskComment[] {
  if (taskId !== "tsk_ui") return [];

  const now = new Date().toISOString();
  return [
    {
      id: "comment_demo",
      taskId,
      authorUserId: "usr_demo",
      authorName: "ProjectFlare",
      body: "Phase 1 should make task updates and comments usable from the first screen.",
      createdAt: now,
      updatedAt: now,
    },
  ];
}

export function demoDependencies(): TaskDependency[] {
  const now = new Date().toISOString();
  return [
    {
      taskId: "tsk_ui",
      dependsOnTaskId: "tsk_schema",
      taskTitle: "Build project command center",
      dependsOnTitle: "Design D1 schema",
      createdAt: now,
    },
    {
      taskId: "tsk_webhooks",
      dependsOnTaskId: "tsk_schema",
      taskTitle: "Accept generic webhook tasks",
      dependsOnTitle: "Design D1 schema",
      createdAt: now,
    },
  ];
}

export function demoWikiPages(projectId: string): WikiPage[] {
  const now = new Date().toISOString();
  return [
    {
      id: "wiki_overview",
      project_id: projectId,
      parent_page_id: null,
      title: "MVP Scope",
      slug: "mvp-scope",
      body_markdown:
        "# MVP Scope\n\nProjectFlare starts as a Cloudflare-only project OS.\n\n- Task board\n- Gantt timeline\n- Markdown wiki\n- Webhook intake",
      created_by_user_id: null,
      updated_by_user_id: null,
      created_at: now,
      updated_at: now,
      revision: 1,
    },
  ];
}

export function demoWikiRevisions(pageId: string): WikiRevision[] {
  return [
    {
      id: "wiki_revision_demo",
      wiki_page_id: pageId,
      body_markdown: "# MVP Scope\n\nInitial demo revision.",
      author_user_id: "usr_demo",
      author_name: "ProjectFlare",
      created_at: new Date().toISOString(),
    },
  ];
}

export function demoGitHubRepositories(workspaceId: string): GitHubRepository[] {
  const now = new Date().toISOString();
  return [
    {
      id: "github_repo_demo",
      github_integration_id: "github_integration_demo",
      project_id: "prj_launch",
      owner: "example",
      name: "projectflare",
      repository_url: "https://github.com/example/projectflare",
      created_at: now,
      updated_at: now,
    },
  ].filter(() => workspaceId === "ws_demo");
}

export function demoWebhookEndpoints(projectId: string): WebhookEndpoint[] {
  if (projectId !== "prj_launch") return [];

  const now = new Date().toISOString();
  return [
    {
      id: "webhook_endpoint_demo",
      project_id: projectId,
      name: "Demo intake",
      secret_hash: "stored",
      mapping_json: JSON.stringify({ source: "demo", defaultPriority: "medium" }),
      enabled: 1,
      created_at: now,
      updated_at: now,
    },
  ];
}
