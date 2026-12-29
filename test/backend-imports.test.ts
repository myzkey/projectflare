import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { describe, expect, it } from "vitest";

// The backend's module graph at run time: relative imports and `@projectflare/core/...`, as the sources write them.
// Type-only imports are left out: they are erased and cannot make a cycle when the Worker loads.
const repo = join(import.meta.dirname, "..");
const roots = ["packages/core/src", "packages/cloudflare/src"].map((dir) => join(repo, dir));

function files(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) =>
    entry.isDirectory() ? files(join(dir, entry.name)) : entry.name.endsWith(".ts") ? [join(dir, entry.name)] : [],
  );
}

function resolveImport(from: string, target: string): string | null {
  const base = target.startsWith("@projectflare/core/")
    ? join(repo, "packages/core/src", target.slice("@projectflare/core/".length))
    : target.startsWith(".")
      ? resolve(dirname(from), target)
      : null;
  if (!base) return null;
  for (const candidate of [`${base}.ts`, join(base, "index.ts"), base]) {
    if (existsSync(candidate) && statSync(candidate).isFile()) return candidate;
  }
  return null;
}

const sources = roots.flatMap(files);
const imports = new Map(
  sources.map((file) => {
    const text = readFileSync(file, "utf8");
    const targets = [
      ...text.matchAll(/(?:^|\n)\s*(?:import|export)(?!\s+type\b)[^;]*?from\s+"([^"]+)"|import\(\s*"([^"]+)"/g),
    ]
      .map((match) => match[1] ?? match[2])
      .map((target) => resolveImport(file, target))
      .filter((target): target is string => target !== null);
    return [file, targets] as const;
  }),
);
const name = (file: string) => relative(repo, file);

describe("backend imports", () => {
  it("have no cycles", () => {
    const cycles: string[] = [];
    const state = new Map<string, "open" | "done">();
    const stack: string[] = [];
    const visit = (file: string) => {
      state.set(file, "open");
      stack.push(file);
      for (const target of imports.get(file) ?? []) {
        if (state.get(target) === "open")
          cycles.push([...stack.slice(stack.indexOf(target)), target].map(name).join(" -> "));
        else if (!state.has(target)) visit(target);
      }
      stack.pop();
      state.set(file, "done");
    };
    for (const file of sources) if (!state.has(file)) visit(file);
    expect(cycles).toEqual([]);
  });

  it("load their own modules statically (a dynamic import hides a dependency)", () => {
    // A package loaded on demand (the PostgreSQL driver) is not one of them.
    const dynamic = sources
      .filter((file) => /\bimport\(\s*["'](\.|@projectflare\/)/.test(readFileSync(file, "utf8")))
      .map(name);
    expect(dynamic).toEqual([]);
  });

  it("keep core free of the Worker and of the presentation layer", () => {
    const core = sources.filter((file) => file.includes("packages/core/src/"));
    const outside = core.flatMap((file) =>
      (imports.get(file) ?? [])
        .filter((target) => !target.includes("packages/core/src/"))
        .map((target) => `${name(file)} -> ${name(target)}`),
    );
    expect(outside).toEqual([]);
  });

  it("keep MCP and automations off the HTTP routes", () => {
    const callers = sources.filter((file) => /presentation\/(mcp|automation)\//.test(file));
    const intoHttp = callers.flatMap((file) =>
      (imports.get(file) ?? [])
        .filter((target) => /presentation\/http\/(actions|worker|[a-z-]+-routes)\.ts$/.test(target))
        .map((target) => `${name(file)} -> ${name(target)}`),
    );
    expect(intoHttp).toEqual([]);
  });
});

// What presentation may take from the database side: nothing to compose use cases with (their ports come from the
// composition root, infrastructure/adapters.ts, which picks the SQL or the demo's adapters), never Kysely, SQL
// helpers, the schema's row types or a repository's query functions; a type a repository exports for its own
// payloads only. Error translation (constraint-errors.ts), the per-request connection (`withDatabase`) and the
// schema's status (health, diagnostics) are edge work. Whether a database is bound is never asked (`hasDatabase`).
const databaseRoot = join(repo, "packages/cloudflare/src/infrastructure/database");
const allowedFrom: Record<string, (name: string) => boolean> = {
  "database.ts": (symbol) => symbol === "withDatabase",
  "constraint-errors.ts": () => true,
  "schema-status.ts": (symbol) => symbol === "createSchemaStatus",
};
function presentationDatabaseImports(file: string) {
  const text = readFileSync(file, "utf8");
  const statements = [...text.matchAll(/(?:^|[\n;])\s*import\s+(type\s+)?([^;]*?)\s+from\s+"([^"]+)"/g)];
  return statements.flatMap(([, typeOnly, clause, target]) => {
    if (target === "kysely" || target.startsWith("kysely/")) return [`${target}`];
    const resolved = resolveImport(file, target);
    if (!resolved || !resolved.startsWith(`${databaseRoot}/`)) return [];
    const module = relative(databaseRoot, resolved);
    const specifiers = (clause.match(/\{([^}]*)\}/)?.[1] ?? "")
      .split(",")
      .map((name) => name.trim())
      .filter(Boolean);
    const isType = (name: string) => Boolean(typeOnly) || name.startsWith("type ");
    const names = specifiers.filter((name) => !isType(name)).map((name) => name.split(/\s+as\s+/)[0]);
    if (/^[\w$]+\s*(,|$)|\*\s+as/.test(clause.trim())) names.push("<default or namespace>");
    // A type a repository exports for its own payloads is no query; the database's own types (rows, Kysely) are.
    const types = module.startsWith("repositories/") ? [] : specifiers.filter(isType);
    const allowed = module.startsWith("repositories/") ? () => false : (allowedFrom[module] ?? (() => false));
    return [...names.filter((symbol) => !allowed(symbol)), ...types].map((symbol) => `${module}: ${symbol}`);
  });
}

describe("presentation and the database", () => {
  const presentation = sources.filter((file) => file.includes("packages/cloudflare/src/presentation/"));

  it.each(presentation.map((file) => [name(file), file]))(
    "%s reaches the database only through the composition root",
    (_name, file) => {
      expect(presentationDatabaseImports(file)).toEqual([]);
    },
  );
});

// The demo (no database) is the composition root's choice of adapters: nothing else asks whether a database is bound.
// The schema's status reports it (health), and managed mode, which provisions its database, refuses to run without.
const asksForDatabase = new Set([
  "packages/cloudflare/src/infrastructure/adapters.ts",
  "packages/cloudflare/src/infrastructure/database/schema-status.ts",
  "packages/cloudflare/src/infrastructure/cloudflare/identity/managed-user.ts",
]);

describe("the demo's adapters", () => {
  it("are chosen in the composition root only", () => {
    const askers = sources
      .filter((file) => !file.endsWith("infrastructure/database/database.ts"))
      .filter((file) => /\bhasDatabase\b/.test(readFileSync(file, "utf8")))
      .map(name)
      .filter((file) => !asksForDatabase.has(file));
    expect(askers).toEqual([]);
  });
});

// The task aggregate in core is the domain's, not the database's: its entities (the task, its project's statuses,
// its comments and dependencies, its recorded changes and the read models built from them, the inbox's
// notifications) and the ports that carry them import nothing from outside core (not even a type: no
// schema, row type or Kysely), and their fields are named as the domain names them, not after columns (snake_case,
// which the repositories' mappers and the presenters translate).
const taskAggregate = [
  "packages/core/src/domain/task.ts",
  "packages/core/src/domain/task-status.ts",
  "packages/core/src/domain/task-tree.ts",
  "packages/core/src/domain/task-history.ts",
  "packages/core/src/domain/task-edit-conflict.ts",
  "packages/core/src/domain/task-collaboration.ts",
  "packages/core/src/domain/task-timeline.ts",
  "packages/core/src/domain/task-metrics.ts",
  "packages/core/src/domain/project-report.ts",
  "packages/core/src/domain/automation.ts",
  "packages/core/src/domain/inbox.ts",
  "packages/core/src/ports/tasks.ts",
  "packages/core/src/ports/task-history.ts",
  "packages/core/src/ports/queue.ts",
  "packages/core/src/ports/recurrences.ts",
  "packages/core/src/ports/task-flow.ts",
  "packages/core/src/ports/task-import.ts",
  "packages/core/src/ports/task-collaboration.ts",
  "packages/core/src/ports/projects.ts",
  "packages/core/src/ports/inbox.ts",
  "packages/core/src/ports/automation.ts",
  "packages/core/src/ports/generic-webhook.ts",
  "packages/core/src/application/usecases/manage-tasks.ts",
  "packages/core/src/application/usecases/manage-task-collaboration.ts",
  "packages/core/src/application/usecases/task-flow.ts",
  "packages/core/src/application/usecases/task-follow-ups.ts",
  "packages/core/src/application/usecases/task-history.ts",
  "packages/core/src/application/usecases/manage-inbox.ts",
  "packages/core/src/application/usecases/import-tasks.ts",
].map((file) => join(repo, file));

/**
 * The field names of an object type declared as `export type <name> = { ... };` in the text, over several lines or
 * on one (`export type <name> = { a: string; b: number };`).
 */
function fieldsOf(text: string, type: string): string[] {
  const start = text.indexOf(`export type ${type} = {`);
  if (start < 0) throw new Error(`${type} not found`);
  const line = text.slice(start, text.indexOf("\n", start));
  if (line.trimEnd().endsWith("};")) {
    const body = line.slice(line.indexOf("{") + 1, line.lastIndexOf("}"));
    return [...body.matchAll(/(?:^|;)\s*(\w+)\??:/g)].map((match) => match[1] as string);
  }
  const body = text.slice(start, text.indexOf("\n};", start));
  return [...body.matchAll(/^ {2}(\w+)\??:/gm)].map((match) => match[1] as string);
}

describe("the task aggregate in core", () => {
  it("imports nothing from outside core, not even a type", () => {
    const outside = taskAggregate.flatMap((file) =>
      [...readFileSync(file, "utf8").matchAll(/(?:^|\n)\s*(?:import|export)[^;]*?from\s+"([^"]+)"/g)]
        .map((match) => match[1] as string)
        .filter((target) => {
          const resolved = resolveImport(file, target);
          return resolved ? !resolved.includes("packages/core/src/") : !target.startsWith("node:");
        })
        .map((target) => `${name(file)} -> ${target}`),
    );
    expect(outside).toEqual([]);
  });

  it("names the task's fields as the domain does, not after columns", () => {
    const types: Record<string, string[]> = {
      "packages/core/src/domain/task.ts": ["Task", "TaskStatusFlags"],
      "packages/core/src/domain/task-status.ts": ["TaskStatusDefinition"],
      "packages/core/src/ports/tasks.ts": ["TaskUpdatePatch", "TaskStatusUpdatePatch"],
      "packages/core/src/domain/task-collaboration.ts": ["TaskComment", "TaskDependency"],
      "packages/core/src/ports/task-collaboration.ts": ["TaskNotificationTarget"],
      "packages/core/src/domain/task-metrics.ts": ["MetricsStatus", "StatusChange", "MetricsTask"],
      "packages/core/src/domain/task-history.ts": ["TaskEvent"],
      "packages/core/src/domain/project-report.ts": ["ReportTask", "ProjectReport"],
      "packages/core/src/domain/inbox.ts": ["InboxNotification"],
      "packages/core/src/domain/automation.ts": ["OverdueTask"],
      "packages/core/src/ports/inbox.ts": ["InboxTaskContext"],
    };
    const fields = Object.entries(types).flatMap(([file, names]) => {
      const text = readFileSync(join(repo, file), "utf8");
      return names.flatMap((type) => fieldsOf(text, type).map((field) => `${type}.${field}`));
    });
    expect(fields).toContain("Task.projectId");
    expect(fields).toContain("TaskStatusDefinition.isDone");
    expect(fields).toContain("TaskStatusFlags.isArchived");
    expect(fields).toContain("TaskComment.authorUserId");
    expect(fields).toContain("OverdueTask.dueOn");
    expect(fields).toContain("TaskEvent.oldValue");
    expect(fields).toContain("StatusChange.taskId");
    expect(fields).toContain("MetricsTask.createdAt");
    expect(fields).toContain("ReportTask.assigneeName");
    expect(fields).toContain("ProjectReport.openWithDueDate");
    expect(fields).toContain("InboxNotification.readAt");
    expect(fields.filter((field) => field.includes("_"))).toEqual([]);
  });
});

// The project aggregate in core follows the same rule: the project, its milestones and task categories and its member
// list (the project-member read model), the ports that carry them and their use cases import nothing from outside
// core, and their fields are named as the domain names them (project-mapper.ts, milestone-mapper.ts and
// task-category-mapper.ts know the columns; presentation/project-presenter.ts gives today's JSON).
const projectAggregate = [
  "packages/core/src/domain/project.ts",
  "packages/core/src/domain/milestone.ts",
  "packages/core/src/domain/task-category.ts",
  "packages/core/src/domain/access.ts",
  "packages/core/src/ports/projects.ts",
  "packages/core/src/ports/milestones.ts",
  "packages/core/src/ports/task-categories.ts",
  "packages/core/src/ports/members.ts",
  "packages/core/src/application/usecases/manage-projects.ts",
  "packages/core/src/application/usecases/manage-milestones.ts",
  "packages/core/src/application/usecases/manage-task-categories.ts",
  "packages/core/src/application/usecases/manage-members.ts",
].map((file) => join(repo, file));

describe("the project aggregate in core", () => {
  it("imports nothing from outside core, not even a type", () => {
    const outside = projectAggregate.flatMap((file) =>
      [...readFileSync(file, "utf8").matchAll(/(?:^|\n)\s*(?:import|export)[^;]*?from\s+"([^"]+)"/g)]
        .map((match) => match[1] as string)
        .filter((target) => {
          const resolved = resolveImport(file, target);
          return resolved ? !resolved.includes("packages/core/src/") : !target.startsWith("node:");
        })
        .map((target) => `${name(file)} -> ${target}`),
    );
    expect(outside).toEqual([]);
  });

  it("names the project's fields as the domain does, not after columns", () => {
    const types: Record<string, string[]> = {
      "packages/core/src/domain/project.ts": ["Project"],
      "packages/core/src/domain/milestone.ts": ["Milestone"],
      "packages/core/src/domain/task-category.ts": ["TaskCategory"],
      "packages/core/src/ports/projects.ts": ["ProjectUpdatePatch", "ProjectMemberInput"],
      "packages/core/src/ports/milestones.ts": ["MilestoneUpdatePatch"],
      "packages/core/src/ports/task-categories.ts": ["TaskCategoryUpdatePatch"],
      "packages/core/src/ports/members.ts": ["ProjectMember", "ProjectMembership"],
    };
    const fields = Object.entries(types).flatMap(([file, names]) => {
      const text = readFileSync(join(repo, file), "utf8");
      return names.flatMap((type) => fieldsOf(text, type).map((field) => `${type}.${field}`));
    });
    expect(fields).toContain("Project.workspaceId");
    expect(fields).toContain("Project.githubRepositoryUrl");
    expect(fields).toContain("Milestone.dueOn");
    expect(fields).toContain("TaskCategory.taskCount");
    expect(fields).toContain("ProjectMembership.projectRole");
    expect(fields).toContain("MilestoneUpdatePatch.updatedAt");
    expect(fields.filter((field) => field.includes("_"))).toEqual([]);
  });
});

// The wiki aggregate in core follows the same rule: its pages, revisions and attachments, the ports that carry them
// and their use cases import nothing from outside core, and their fields are named as the domain names them
// (wiki-mapper.ts and attachment-mapper.ts know the columns; presentation/wiki-presenter.ts and
// presentation/attachment-presenter.ts give today's JSON).
const wikiAggregate = [
  "packages/core/src/domain/wiki.ts",
  "packages/core/src/domain/attachment.ts",
  "packages/core/src/ports/wiki.ts",
  "packages/core/src/ports/attachments.ts",
  "packages/core/src/application/usecases/manage-wiki.ts",
  "packages/core/src/application/usecases/manage-attachments.ts",
].map((file) => join(repo, file));

describe("the wiki aggregate in core", () => {
  it("imports nothing from outside core, not even a type", () => {
    const outside = wikiAggregate.flatMap((file) =>
      [...readFileSync(file, "utf8").matchAll(/(?:^|\n)\s*(?:import|export)[^;]*?from\s+"([^"]+)"/g)]
        .map((match) => match[1] as string)
        .filter((target) => {
          const resolved = resolveImport(file, target);
          return resolved ? !resolved.includes("packages/core/src/") : !target.startsWith("node:");
        })
        .map((target) => `${name(file)} -> ${target}`),
    );
    expect(outside).toEqual([]);
  });

  it("names the wiki's fields as the domain does, not after columns", () => {
    const types: Record<string, string[]> = {
      "packages/core/src/domain/wiki.ts": ["WikiPage", "WikiRevision"],
      "packages/core/src/domain/attachment.ts": ["Attachment"],
      "packages/core/src/ports/wiki.ts": ["WikiPageUpdatePatch"],
      "packages/core/src/ports/attachments.ts": ["AttachmentOwner"],
    };
    const fields = Object.entries(types).flatMap(([file, names]) => {
      const text = readFileSync(join(repo, file), "utf8");
      return names.flatMap((type) => fieldsOf(text, type).map((field) => `${type}.${field}`));
    });
    expect(fields).toContain("WikiPage.parentPageId");
    expect(fields).toContain("WikiPage.bodyMarkdown");
    expect(fields).toContain("WikiRevision.revisionNumber");
    expect(fields).toContain("Attachment.ownerType");
    expect(fields).toContain("AttachmentOwner.workspaceId");
    expect(fields).toContain("WikiPageUpdatePatch.updatedAt");
    expect(fields.filter((field) => field.includes("_"))).toEqual([]);
  });
});

// The organization aggregate in core follows the same rule: the organization, its members and invitations, a member's
// projects, the user's roles and the inbox's mention candidates, the ports that carry them and their use cases import
// nothing from outside core, and their fields are named as the domain names them (workspace-mapper.ts and
// invitation-mapper.ts know the columns; presentation/workspace-presenter.ts gives today's JSON).
const workspaceAggregate = [
  "packages/core/src/domain/project.ts",
  "packages/core/src/domain/access.ts",
  "packages/core/src/domain/inbox.ts",
  "packages/core/src/ports/members.ts",
  "packages/core/src/ports/projects.ts",
  "packages/core/src/ports/users.ts",
  "packages/core/src/application/usecases/manage-members.ts",
  "packages/core/src/application/usecases/manage-projects.ts",
].map((file) => join(repo, file));

describe("the organization aggregate in core", () => {
  it("imports nothing from outside core, not even a type", () => {
    const outside = workspaceAggregate.flatMap((file) =>
      [...readFileSync(file, "utf8").matchAll(/(?:^|\n)\s*(?:import|export)[^;]*?from\s+"([^"]+)"/g)]
        .map((match) => match[1] as string)
        .filter((target) => {
          const resolved = resolveImport(file, target);
          return resolved ? !resolved.includes("packages/core/src/") : !target.startsWith("node:");
        })
        .map((target) => `${name(file)} -> ${target}`),
    );
    expect(outside).toEqual([]);
  });

  it("names the organization's fields as the domain does, not after columns", () => {
    const types: Record<string, string[]> = {
      "packages/core/src/domain/project.ts": ["Workspace"],
      "packages/core/src/domain/inbox.ts": ["MentionCandidate"],
      "packages/core/src/ports/members.ts": [
        "WorkspaceMember",
        "UserWorkspaceRole",
        "UserProjectRole",
        "KnownUser",
        "Invitation",
        "MemberProject",
        "MemberProfileProject",
        "MemberProfile",
      ],
      "packages/core/src/ports/users.ts": ["UserProfile"],
    };
    const fields = Object.entries(types).flatMap(([file, names]) => {
      const text = readFileSync(join(repo, file), "utf8");
      return names.flatMap((type) => fieldsOf(text, type).map((field) => `${type}.${field}`));
    });
    expect(fields).toContain("Workspace.createdAt");
    expect(fields).toContain("Workspace.checklistDismissedAt");
    expect(fields).toContain("MentionCandidate.userId");
    expect(fields).toContain("WorkspaceMember.userId");
    expect(fields).toContain("UserWorkspaceRole.workspaceId");
    expect(fields).toContain("Invitation.invitedByUserId");
    expect(fields).toContain("MemberProfileProject.viaWorkspace");
    expect(fields).toContain("MemberProject.openTaskCount");
    expect(fields.filter((field) => field.includes("_"))).toEqual([]);
  });
});

// The rest of core follows the same rule: automation rules and runs, webhook endpoints, webhook events and
// notification channels, API tokens, saved views, task templates, recurrences, linked GitHub repositories, installed
// plugins and the audit log's page. Their files import nothing from outside core, and their fields are named as the
// domain names them (the *-mapper.ts files in infrastructure know the columns; the presenters in presentation give
// today's JSON).
const remainingAggregates = [
  "packages/core/src/domain/automation.ts",
  "packages/core/src/domain/webhook.ts",
  "packages/core/src/domain/notification.ts",
  "packages/core/src/domain/api-token.ts",
  "packages/core/src/domain/saved-view.ts",
  "packages/core/src/domain/task-template.ts",
  "packages/core/src/domain/recurrence.ts",
  "packages/core/src/domain/github.ts",
  "packages/core/src/domain/plugin.ts",
  "packages/core/src/ports/automation.ts",
  "packages/core/src/ports/webhook-endpoints.ts",
  "packages/core/src/ports/webhook-events.ts",
  "packages/core/src/ports/generic-webhook.ts",
  "packages/core/src/ports/github-sync.ts",
  "packages/core/src/ports/github-repositories.ts",
  "packages/core/src/ports/notifications.ts",
  "packages/core/src/ports/api-tokens.ts",
  "packages/core/src/ports/saved-views.ts",
  "packages/core/src/ports/task-templates.ts",
  "packages/core/src/ports/recurrences.ts",
  "packages/core/src/ports/plugins.ts",
  "packages/core/src/ports/audit.ts",
  "packages/core/src/application/usecases/manage-automations.ts",
  "packages/core/src/application/usecases/run-automations.ts",
  "packages/core/src/application/usecases/manage-webhook-endpoints.ts",
  "packages/core/src/application/usecases/webhook-events.ts",
  "packages/core/src/application/usecases/handle-generic-webhook.ts",
  "packages/core/src/application/usecases/process-github-webhook.ts",
  "packages/core/src/application/usecases/manage-github-repositories.ts",
  "packages/core/src/application/usecases/manage-notifications.ts",
  "packages/core/src/application/usecases/manage-api-tokens.ts",
  "packages/core/src/application/usecases/manage-saved-views.ts",
  "packages/core/src/application/usecases/manage-task-templates.ts",
  "packages/core/src/application/usecases/manage-recurrences.ts",
  "packages/core/src/application/usecases/manage-plugins.ts",
  "packages/core/src/application/usecases/audit-log.ts",
].map((file) => join(repo, file));

describe("the remaining aggregates in core", () => {
  it("import nothing from outside core, not even a type", () => {
    const outside = remainingAggregates.flatMap((file) =>
      [...readFileSync(file, "utf8").matchAll(/(?:^|\n)\s*(?:import|export)[^;]*?from\s+"([^"]+)"/g)]
        .map((match) => match[1] as string)
        .filter((target) => {
          const resolved = resolveImport(file, target);
          return resolved ? !resolved.includes("packages/core/src/") : !target.startsWith("node:");
        })
        .map((target) => `${name(file)} -> ${target}`),
    );
    expect(outside).toEqual([]);
  });

  it("name their fields as the domain does, with real booleans", () => {
    const types: Record<string, string[]> = {
      "packages/core/src/domain/automation.ts": ["AutomationRule"],
      "packages/core/src/ports/automation.ts": ["AutomationRunSummary"],
      "packages/core/src/domain/webhook.ts": ["WebhookEndpoint", "WebhookEvent"],
      "packages/core/src/ports/generic-webhook.ts": ["WebhookEndpointRecord"],
      "packages/core/src/ports/github-sync.ts": ["GitHubTaskRecord"],
      "packages/core/src/domain/notification.ts": ["NotificationChannel", "Notification"],
      "packages/core/src/domain/api-token.ts": ["ApiToken"],
      "packages/core/src/domain/saved-view.ts": ["SavedView"],
      "packages/core/src/domain/task-template.ts": ["TaskTemplate"],
      "packages/core/src/domain/recurrence.ts": ["Recurrence", "RecurrenceRun"],
      "packages/core/src/ports/recurrences.ts": ["TaskRecurrenceOrigin"],
      "packages/core/src/domain/github.ts": ["GitHubRepository"],
      "packages/core/src/domain/plugin.ts": ["InstalledPlugin"],
      "packages/core/src/ports/audit.ts": ["AuditLogRecord"],
    };
    const fields = Object.entries(types).flatMap(([file, names]) => {
      const text = readFileSync(join(repo, file), "utf8");
      return names.flatMap((type) => fieldsOf(text, type).map((field) => `${type}.${field}`));
    });
    expect(fields).toContain("AutomationRule.projectId");
    expect(fields).toContain("AutomationRunSummary.ruleName");
    expect(fields).toContain("WebhookEndpoint.secretHash");
    expect(fields).toContain("WebhookEvent.payloadJson");
    expect(fields).toContain("NotificationChannel.channelType");
    expect(fields).toContain("ApiToken.projectIds");
    expect(fields).toContain("SavedView.ownerUserId");
    expect(fields).toContain("TaskTemplate.categoryId");
    expect(fields).toContain("Recurrence.skipIfOpen");
    expect(fields).toContain("RecurrenceRun.occurrenceDate");
    expect(fields).toContain("TaskRecurrenceOrigin.templateName");
    expect(fields).toContain("GitHubRepository.githubIntegrationId");
    expect(fields).toContain("InstalledPlugin.capabilitiesJson");
    expect(fields).toContain("AuditLogRecord.actorName");
    expect(fields.filter((field) => field.includes("_"))).toEqual([]);
    // A flag is a boolean, not the 0/1 a column keeps it as.
    const numberFlags = Object.keys(types).flatMap((file) =>
      [
        ...readFileSync(join(repo, file), "utf8").matchAll(
          /^\s+(enabled|cascade|skipIfOpen|startOnOccurrence)\??: number/gm,
        ),
      ].map((match) => `${name(join(repo, file))}: ${match[1]}`),
    );
    expect(numberFlags).toEqual([]);
  });
});

/** Removes comments and the text of string literals, so that only code is left to read. */
function codeOnly(text: string): string {
  return text
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/\/\/[^\n]*/g, "")
    .replace(/"(?:\\.|[^"\\\n])*"/g, '""')
    .replace(/'(?:\\.|[^'\\\n])*'/g, "''")
    .replace(/`(?:\\.|[^`\\])*`/g, "``");
}

/** Every field declared in a type (alias or interface) of the file, as `Type.field`, nested object types included. */
function declaredFields(text: string): string[] {
  const code = codeOnly(text);
  const found: string[] = [];
  for (const declaration of code.matchAll(/(?:^|\n)\s*(?:export\s+)?(?:type|interface)\s+(\w+)[^={]*[={]/g)) {
    const start = (declaration.index ?? 0) + declaration[0].length;
    let depth = code[start - 1] === "=" ? 0 : 1;
    let end = start;
    for (; end < code.length; end++) {
      const char = code[end] as string;
      if ("{(<[".includes(char)) depth++;
      else if ("})>]".includes(char)) depth--;
      else if (char === ";" && depth === 0) break;
      if (depth < 0) break;
    }
    for (const field of code.slice(start, end).matchAll(/(?:^|[{;,(\n])\s*(?:readonly\s+)?([A-Za-z]\w*)\??\s*:/g)) {
      found.push(`${declaration[1]}.${field[1]}`);
    }
  }
  return found;
}

// What core still names after columns or another system's format: each with the reason it stays for now. A new
// snake_case field in a core type fails this test; one listed here may go.
const snakeCaseFieldsAllowed: Record<string, string[]> = {
  // GitHub's own webhook payload: the format GitHub sends.
  "packages/core/src/domain/github.ts": [
    "GitHubWebhookPayload.full_name",
    "GitHubWebhookPayload.html_url",
    "GitHubWebhookPayload.updated_at",
    "GitHubWebhookPayload.pull_request",
    "GitHubWebhookPayload.author_association",
  ],
  // Updating the installation (system updates and deployments): not converted yet.
  "packages/core/src/domain/system-update.ts": [
    "SystemUpdate.commit_sha",
    "SystemUpdate.from_build",
    "SystemUpdate.requested_by_user_id",
    "SystemUpdate.hook_build_uuid",
    "SystemUpdate.build_uuid",
    "SystemUpdate.requested_at",
    "SystemUpdate.started_at",
    "SystemUpdate.finished_at",
    "SystemDeployment.commit_sha",
    "SystemDeployment.version_id",
    "SystemDeployment.update_id",
    "SystemDeployment.build_uuid",
    "SystemDeployment.deployed_at",
  ],
};

describe("core's types", () => {
  it("name no field after a column, but those listed with their reason", () => {
    const coreTypes = ["packages/core/src/domain", "packages/core/src/ports"].flatMap((dir) => files(join(repo, dir)));
    const unexpected = coreTypes.flatMap((file) => {
      const allowed = new Set(snakeCaseFieldsAllowed[relative(repo, file)] ?? []);
      return declaredFields(readFileSync(file, "utf8"))
        .filter((field) => field.split(".")[1]?.includes("_") && !allowed.has(field))
        .map((field) => `${relative(repo, file)}: ${field}`);
    });
    expect([...new Set(unexpected)]).toEqual([]);
  });

  it("finds the fields it is meant to find", () => {
    const sample = `export type A = { id: string; created_at: string };\nexport type B = {\n  nested: { row_id: number };\n  list(): Promise<{ project_id: string }[]>;\n};`;
    expect(declaredFields(sample)).toEqual(["A.id", "A.created_at", "B.nested", "B.row_id", "B.project_id"]);
  });
});
