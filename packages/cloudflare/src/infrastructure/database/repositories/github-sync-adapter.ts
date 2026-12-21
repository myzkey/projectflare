import type {
  GitHubNotificationInput,
  GitHubSyncPorts,
  GitHubTaskCreateInput,
  GitHubTaskRecord,
  GitHubTaskUpdateInput,
} from "../../../../../core/src/ports/github-sync";
import { database, hasDatabase, sqlNow } from "../database";
import type { Env } from "../../cloudflare/env";
import { numberedTaskInsert } from "./task-repository";

export function createGitHubSyncPorts(
  env: Env,
  notifyProject: (projectId: string, input: GitHubNotificationInput) => Promise<void>,
): GitHubSyncPorts {
  return {
    ids: {
      create: () => crypto.randomUUID(),
    },
    projects: {
      findIdByRepositoryFullName: (repositoryFullName) => findProjectIdForGitHubRepository(env, repositoryFullName),
    },
    webhookEvents: {
      markProcessed: (eventId, status) => markWebhookEventProcessed(env, eventId, status),
    },
    tasks: {
      findByGitHubIssueUrl: (issueUrl) => findTaskByGitHubIssueUrl(env, issueUrl),
      createFromIssue: (input) => createTaskFromGitHubIssue(env, input),
      updateFromIssue: (id, input) => updateTaskFromGitHubIssue(env, id, input),
      updateLinkedIssueStatus: async (issueUrl, status, progress) => {
        if (!hasDatabase(env)) return;

        await database(env)
          .db.updateTable("tasks")
          .set({ status, progress, updated_at: sqlNow() })
          .where("github_issue_url", "=", issueUrl)
          .execute();
      },
    },
    comments: {
      createGitHubComment: async (input) => {
        if (!hasDatabase(env)) return;

        await database(env)
          .db.insertInto("task_comments")
          .values({
            id: input.id,
            task_id: input.taskId,
            author_user_id: null,
            body: `[GitHub:${input.author}] ${input.body}`,
          })
          .execute();
      },
    },
    notifications: {
      notifyProject,
    },
  };
}

async function findProjectIdForGitHubRepository(env: Env, repositoryFullName: string): Promise<string | null> {
  if (!hasDatabase(env)) return null;

  const [owner, name] = repositoryFullName.split("/");
  if (!owner || !name) return null;

  const repo = await database(env)
    .db.selectFrom("github_repositories")
    .select("project_id")
    .where("owner", "=", owner)
    .where("name", "=", name)
    .orderBy("updated_at", "desc")
    .orderBy("id", "desc")
    .limit(1)
    .executeTakeFirst();

  return repo?.project_id || null;
}

async function markWebhookEventProcessed(env: Env, eventId: string, status: string): Promise<void> {
  if (!hasDatabase(env)) return;

  await database(env)
    .db.updateTable("webhook_events")
    .set({ status, processed_at: sqlNow() })
    .where("id", "=", eventId)
    .execute();
}

async function findTaskByGitHubIssueUrl(env: Env, issueUrl: string): Promise<GitHubTaskRecord | null> {
  if (!hasDatabase(env)) return null;

  return (
    (await database(env)
      .db.selectFrom("tasks")
      .select(["id", "project_id", "title"])
      .where("github_issue_url", "=", issueUrl)
      .limit(1)
      .executeTakeFirst()) ?? null
  );
}

async function createTaskFromGitHubIssue(env: Env, input: GitHubTaskCreateInput): Promise<void> {
  if (!hasDatabase(env)) return;

  const { db, batch } = database(env);
  // Numbered in its project like every task (PF-142).
  await batch(
    numberedTaskInsert(db, {
      id: input.id,
      project_id: input.projectId,
      title: input.title,
      description: input.description,
      status: input.status,
      priority: "medium",
      progress: input.progress,
      source: "github",
      external_url: input.issueUrl,
      github_issue_url: input.issueUrl,
    }),
  );
}

async function updateTaskFromGitHubIssue(env: Env, id: string, input: GitHubTaskUpdateInput): Promise<void> {
  if (!hasDatabase(env)) return;

  await database(env)
    .db.updateTable("tasks")
    .set({
      title: input.title,
      description: input.description,
      status: input.status,
      source: "github",
      updated_at: sqlNow(),
    })
    .where("id", "=", id)
    .execute();
}
