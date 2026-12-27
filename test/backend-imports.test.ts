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
  "packages/core/src/domain/task-history.ts",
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
      "packages/core/src/domain/task.ts": ["Task", "TaskStatusDefinition", "TaskStatusFlags"],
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
