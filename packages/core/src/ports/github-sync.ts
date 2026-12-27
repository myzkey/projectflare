import type { Clock } from "./clock";
import type { WebhookEventRepository } from "./webhook-events";
import type { Text } from "../domain/values";
import type { GitHubWebhookPayload } from "../domain/github";
import type { TaskStatus, TaskStatusDefinition } from "../domain/task";

export type GitHubTaskRecord = {
  id: string;
  project_id: string;
  title: string;
  description?: string | null;
  status: TaskStatus;
};

/** The task of an issue in a project, and the updates already applied (ISO times from GitHub). */
export type GitHubIssueLink = {
  taskId: string | null;
  issueUpdatedAt: string | null;
  pullRequestUpdatedAt: string | null;
};

export type GitHubTaskCreateInput = {
  projectId: string;
  title: string;
  description: string;
  status: TaskStatus;
  /** 100 for a task made finished (a closed issue), else 0; the done status also sets its completion time. */
  progress: number;
  issueUrl: string;
};

/** A change from GitHub; fields left out stay as they are. */
export type GitHubTaskPatch = {
  title?: string;
  description?: string;
  status?: TaskStatus;
};

export type GitHubNotificationInput = {
  title: string;
  body: string;
  source: "github";
};

export type GitHubSyncPorts = {
  ids: {
    create(): string;
  };
  projects: {
    /** The project the repository is linked to: in that organization only, when one is given. */
    findIdByRepositoryFullName(repositoryFullName: string, workspaceId?: string | null): Promise<string | null>;
  };
  clock: Clock;
  /** The event is finished there: processed, or skipped with the reason (no project, an older event). */
  webhookEvents: Pick<WebhookEventRepository, "transition">;
  statuses: {
    /** The project's statuses, archived ones included. */
    list(projectId: string): Promise<TaskStatusDefinition[]>;
  };
  tasks: {
    /**
     * The tasks linked to the issue in the organization of the project the webhook's repository is linked to (one
     * per project at most, through issue sync, but links can be added by hand). Never another organization's: what
     * a webhook names in its text is anybody's to write.
     */
    listByGitHubIssueUrl(issueUrl: string, projectId: string): Promise<GitHubTaskRecord[]>;
    /**
     * Creates the task as the app does: a "created" event, then automations, plugin hooks and the project's
     * notification.
     */
    createFromIssue(input: GitHubTaskCreateInput): Promise<string>;
    /** Changes the task as any other change: recorded in its history, completion and automations included. */
    update(taskId: string, patch: GitHubTaskPatch): Promise<void>;
  };
  /** One task per issue and project, and the order of what was applied to it. */
  issueLinks: {
    find(projectId: string, issueUrl: string): Promise<GitHubIssueLink | null>;
    /**
     * Takes the issue to make its task: true for the one caller that may. A claim left without a task (its worker
     * stopped) can be taken again after a while.
     */
    claim(projectId: string, issueUrl: string): Promise<boolean>;
    /** Gives up a claim whose task could not be made. */
    release(projectId: string, issueUrl: string): Promise<void>;
    /** The issue's task (also for a task linked before links existed). */
    link(projectId: string, issueUrl: string, taskId: string): Promise<void>;
    markApplied(projectId: string, issueUrl: string, kind: "issue" | "pull_request", updatedAt: string): Promise<void>;
  };
  comments: {
    /**
     * Made once per GitHub comment (`externalId`): false when it already is. `body` is the comment as shown, its
     * author's login first (`gitHubCommentBody`).
     */
    createGitHubComment(input: { id: string; taskId: string; body: Text; externalId: string | null }): Promise<boolean>;
    updateGitHubComment(input: { taskId: string; externalId: string; body: Text }): Promise<void>;
    deleteGitHubComment(input: { taskId: string; externalId: string }): Promise<void>;
  };
  notifications: {
    notifyProject(projectId: string, input: GitHubNotificationInput): Promise<void>;
  };
};

export type ProcessGitHubWebhookInput = {
  eventId: string;
  eventName: string;
  repositoryFullName: string | null;
  /** When set, the only project the event may change (a retry is allowed for that project, not another). */
  projectId?: string | null;
  /**
   * Set for a delivery to an organization's own webhook URL: only that organization's repositories match. Without it
   * (the installation-wide URL), the organization that recorded the repository does.
   */
  workspaceId?: string | null;
  payload: GitHubWebhookPayload;
};
