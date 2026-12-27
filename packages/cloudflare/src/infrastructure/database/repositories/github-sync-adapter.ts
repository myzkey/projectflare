import { gitHubIssueClaimMs } from "@projectflare/core/domain/github";
import type {
  GitHubNotificationInput,
  GitHubSyncPorts,
  GitHubTaskCreateInput,
  GitHubTaskPatch,
  GitHubTaskRecord,
} from "@projectflare/core/ports/github-sync";
import type { Clock } from "@projectflare/core/ports/clock";
import { database, hasDatabase, sqlTimestamp } from "../database";
import type { Env } from "../../cloudflare/env";
import { systemClock } from "../../clock";
import { findProjectIdForGitHubRepository } from "./github-repository";
import { createD1TaskRepository } from "./task-repository";

/**
 * `createTask` and `updateTask` make and change a task as the app does (history, completion, automations, hooks);
 * the Worker passes them in, so GitHub changes take the same path as every other change. Comment and event times
 * are read from `clock` (the real one by default), never from the database.
 */
export function createGitHubSyncPorts(
  env: Env,
  notifyProject: (projectId: string, input: GitHubNotificationInput) => Promise<void>,
  updateTask: (taskId: string, patch: GitHubTaskPatch) => Promise<void>,
  createTask: (input: GitHubTaskCreateInput) => Promise<string>,
  clock: Clock = systemClock,
): GitHubSyncPorts {
  return {
    ids: {
      create: () => crypto.randomUUID(),
    },
    projects: {
      findIdByRepositoryFullName: (repositoryFullName, workspaceId) =>
        findProjectIdForGitHubRepository(env, repositoryFullName, workspaceId),
    },
    webhookEvents: {
      markProcessed: (eventId, status, reason) =>
        markWebhookEventProcessed(env, eventId, status, reason ?? null, clock.now()),
    },
    statuses: {
      list: (projectId) => createD1TaskRepository(env).listStatuses(projectId),
    },
    tasks: {
      listByGitHubIssueUrl: (issueUrl, projectId) => listTasksByGitHubIssueUrl(env, issueUrl, projectId),
      createFromIssue: createTask,
      update: updateTask,
    },
    issueLinks: createGitHubIssueLinks(env),
    comments: {
      createGitHubComment: async (input) => {
        if (!hasDatabase(env)) return false;
        const at = sqlTimestamp(clock.now());
        const row = await database(env)
          .db.insertInto("task_comments")
          .values({
            id: input.id,
            task_id: input.taskId,
            author_user_id: null,
            body: input.body,
            external_id: input.externalId,
            created_at: at,
            updated_at: at,
          })
          // Made once per GitHub comment: a repeat finds it.
          .onConflict((oc) => oc.columns(["task_id", "external_id"]).doNothing())
          .returning("id")
          .executeTakeFirst();
        return Boolean(row);
      },
      updateGitHubComment: async (input) => {
        if (!hasDatabase(env)) return;
        await database(env)
          .db.updateTable("task_comments")
          .set({ body: input.body, updated_at: sqlTimestamp(clock.now()) })
          .where("task_id", "=", input.taskId)
          .where("external_id", "=", input.externalId)
          .execute();
      },
      deleteGitHubComment: async (input) => {
        if (!hasDatabase(env)) return;
        await database(env)
          .db.deleteFrom("task_comments")
          .where("task_id", "=", input.taskId)
          .where("external_id", "=", input.externalId)
          .execute();
      },
    },
    notifications: {
      notifyProject,
    },
  };
}

async function markWebhookEventProcessed(
  env: Env,
  eventId: string,
  status: string,
  reason: string | null,
  now: string,
): Promise<void> {
  if (!hasDatabase(env)) return;

  await database(env)
    .db.updateTable("webhook_events")
    .set({ status, error: reason, processed_at: sqlTimestamp(now) })
    .where("id", "=", eventId)
    .execute();
}

function createGitHubIssueLinks(env: Env): GitHubSyncPorts["issueLinks"] {
  const db = () => database(env).db;
  return {
    find: async (projectId, issueUrl) => {
      if (!hasDatabase(env)) return null;
      const row = await db()
        .selectFrom("github_issue_links")
        .select(["task_id", "issue_updated_at", "pull_request_updated_at"])
        .where("project_id", "=", projectId)
        .where("issue_url", "=", issueUrl)
        .executeTakeFirst();
      return row
        ? {
            taskId: row.task_id ?? null,
            issueUpdatedAt: row.issue_updated_at ?? null,
            pullRequestUpdatedAt: row.pull_request_updated_at ?? null,
          }
        : null;
    },
    claim: async (projectId, issueUrl) => {
      if (!hasDatabase(env)) return true;
      const now = new Date();
      const inserted = await db()
        .insertInto("github_issue_links")
        .values({ project_id: projectId, issue_url: issueUrl, task_id: null, claimed_at: now.toISOString() })
        .onConflict((oc) => oc.columns(["project_id", "issue_url"]).doNothing())
        .returning("project_id")
        .executeTakeFirst();
      if (inserted) return true;
      // A claim whose worker stopped before it made the task.
      const stale = new Date(now.getTime() - gitHubIssueClaimMs).toISOString();
      const taken = await db()
        .updateTable("github_issue_links")
        .set({ claimed_at: now.toISOString() })
        .where("project_id", "=", projectId)
        .where("issue_url", "=", issueUrl)
        .where("task_id", "is", null)
        .where("claimed_at", "<", stale)
        .returning("project_id")
        .executeTakeFirst();
      return Boolean(taken);
    },
    release: async (projectId, issueUrl) => {
      if (!hasDatabase(env)) return;
      await db()
        .deleteFrom("github_issue_links")
        .where("project_id", "=", projectId)
        .where("issue_url", "=", issueUrl)
        .where("task_id", "is", null)
        .execute();
    },
    link: async (projectId, issueUrl, taskId) => {
      if (!hasDatabase(env)) return;
      await db()
        .insertInto("github_issue_links")
        .values({ project_id: projectId, issue_url: issueUrl, task_id: taskId, claimed_at: new Date().toISOString() })
        .onConflict((oc) => oc.columns(["project_id", "issue_url"]).doUpdateSet({ task_id: taskId }))
        .execute();
    },
    markApplied: async (projectId, issueUrl, kind, updatedAt) => {
      if (!hasDatabase(env)) return;
      const column = kind === "issue" ? "issue_updated_at" : "pull_request_updated_at";
      await db()
        .updateTable("github_issue_links")
        .set({ [column]: updatedAt })
        .where("project_id", "=", projectId)
        .where("issue_url", "=", issueUrl)
        .execute();
    },
  };
}

async function listTasksByGitHubIssueUrl(env: Env, issueUrl: string, projectId: string): Promise<GitHubTaskRecord[]> {
  if (!hasDatabase(env) || !issueUrl) return [];

  return (
    database(env)
      .db.selectFrom("tasks as t")
      .innerJoin("projects as p", "p.id", "t.project_id")
      .innerJoin("projects as source", "source.workspace_id", "p.workspace_id")
      .select(["t.id", "t.project_id", "t.title", "t.description", "t.status"])
      .where("source.id", "=", projectId)
      .where("t.github_issue_url", "=", issueUrl)
      // Oldest first: of two tasks made for one issue before links, the first is the one linked.
      .orderBy("t.created_at")
      .orderBy("t.id")
      .execute()
  );
}
