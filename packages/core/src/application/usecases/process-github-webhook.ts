import { ApplicationError } from "../../domain/errors";
import {
  closingIssueUrls,
  gitHubCommentAuthor,
  gitHubCommentBody,
  type GitHubWebhookPayload,
} from "../../domain/github";
import type { Text } from "../../domain/values";
import { finishWebhookEvent } from "../../domain/webhook";
import { isReviewStatus, type TaskStatus, type TaskStatusDefinition } from "../../domain/task";
import type { GitHubSyncPorts, ProcessGitHubWebhookInput } from "../../ports/github-sync";

/** Where GitHub moves a task: done, back to open work, or to review (a pull request is open). */
type GitHubState = "open" | "review" | "done";

export async function processGitHubWebhookUseCase(
  input: ProcessGitHubWebhookInput,
  ports: GitHubSyncPorts,
): Promise<void> {
  const projectId = input.repositoryFullName
    ? await ports.projects.findIdByRepositoryFullName(input.repositoryFullName, input.workspaceId ?? null)
    : null;

  if (!projectId) {
    await finish(ports, input.eventId, "skipped", "no_project_match");
    return;
  }
  if (input.projectId && input.projectId !== projectId) {
    await finish(ports, input.eventId, "skipped", "repository_relinked");
    return;
  }

  let outcome: SyncOutcome = "processed";
  if (input.eventName === "issues" && input.payload.issue) {
    outcome = await syncGitHubIssue(projectId, input.payload, ports);
  } else if (input.eventName === "issue_comment" && input.payload.issue && input.payload.comment) {
    outcome = await syncGitHubIssueComment(projectId, input.payload, ports);
  } else if (input.eventName === "pull_request" && input.payload.pull_request) {
    outcome = await syncGitHubPullRequest(projectId, input.repositoryFullName, input.payload, ports);
  }

  if (outcome === "stale") await finish(ports, input.eventId, "skipped", "older_than_applied");
  else if (outcome === "untrusted_author") {
    await finish(ports, input.eventId, "skipped", "untrusted_pull_request_author");
  } else if (outcome === "invalid_comment") {
    await finish(ports, input.eventId, "skipped", "invalid_comment");
  } else await finish(ports, input.eventId, "processed");
}

/** Finished: processed, or skipped with the reason. */
async function finish(ports: GitHubSyncPorts, eventId: string, status: "processed" | "skipped", reason?: string) {
  await ports.webhookEvents.transition(eventId, finishWebhookEvent({ status, reason }, ports.clock.now()));
}

type SyncOutcome = "processed" | "stale" | "untrusted_author" | "invalid_comment";

/** Thrown while another worker makes the issue's task: the event is retried, then finds the task. */
class GitHubIssueBusyError extends Error {
  constructor() {
    super("github_issue_sync_in_progress");
  }
}

/** The issue's link in the project; a task linked before links existed becomes the link. */
async function issueLink(projectId: string, issueUrl: string, ports: GitHubSyncPorts) {
  const link = await ports.issueLinks.find(projectId, issueUrl);
  if (link) return link;
  const legacy = (await ports.tasks.listByGitHubIssueUrl(issueUrl, projectId)).find(
    (task) => task.projectId === projectId,
  );
  if (!legacy) return null;
  await ports.issueLinks.link(projectId, issueUrl, legacy.id);
  return ports.issueLinks.find(projectId, issueUrl);
}

/** Older than what was applied: an event that arrives late does not undo a newer one. */
const isOlder = (updatedAt: string | undefined, applied: string | null) =>
  Boolean(updatedAt && applied && updatedAt < applied);

/**
 * The project's status for a GitHub state; statuses are the project's own, so they are found by kind, not by id.
 * Done: the first done status. Open: the current status if it is open work, else the first open one. Review: the
 * first open status flagged as review (isReviewStatus), whatever its id or name, else as open. Undefined: leave the status as it is.
 */
export function statusForGitHub(
  statuses: TaskStatusDefinition[],
  state: GitHubState,
  current: TaskStatus | null,
): TaskStatus | undefined {
  const active = statuses.filter((status) => !status.isArchived).sort((a, b) => a.position - b.position);
  const open = active.filter((status) => !status.isDone);
  if (state === "done") return active.find((status) => status.isDone)?.id;
  const review = state === "review" ? open.find(isReviewStatus) : undefined;
  if (review) return review.id;
  if (current && open.some((status) => status.id === current)) return current;
  return open[0]?.id;
}

async function syncGitHubIssue(
  projectId: string,
  payload: GitHubWebhookPayload,
  ports: GitHubSyncPorts,
): Promise<SyncOutcome> {
  if (!payload.issue) return "processed";

  const issue = payload.issue;
  const issueUrl = issue.html_url || "";
  const state: GitHubState = issue.state === "closed" ? "done" : "open";
  const title = issue.title || `GitHub Issue #${issue.number || ""}`.trim();
  const description = issue.body || issueUrl;
  const statuses = await ports.statuses.list(projectId);
  const link = await issueLink(projectId, issueUrl, ports);
  if (link && isOlder(issue.updated_at, link.issueUpdatedAt)) return "stale";
  const applied = async () => {
    if (issue.updated_at) await ports.issueLinks.markApplied(projectId, issueUrl, "issue", issue.updated_at);
  };

  if (link?.taskId) {
    const existing = (await ports.tasks.listByGitHubIssueUrl(issueUrl, projectId)).find(
      (task) => task.id === link.taskId,
    );
    if (existing) {
      const status = statusForGitHub(statuses, state, existing.status);
      const changed =
        existing.title !== title ||
        (existing.description !== undefined && existing.description !== description) ||
        (status !== undefined && status !== existing.status);
      // The same issue again (a repeat, a retry): nothing to write, nobody to notify.
      if (changed) {
        await ports.tasks.update(existing.id, { title, description, ...(status ? { status } : {}) });
        await ports.notifications.notifyProject(projectId, {
          title: "GitHub issue updated",
          body: title,
          source: "github",
        });
      }
      await applied();
      return "processed";
    }
  }

  const status = statusForGitHub(statuses, state, null) ?? statusForGitHub(statuses, "open", null);
  if (!status) return "processed";
  // One task per issue: another worker making it (GitHub sends "opened" and "labeled" at once) wins, and this
  // event is retried, then finds the task.
  if (!(await ports.issueLinks.claim(projectId, issueUrl))) throw new GitHubIssueBusyError();
  let taskId: string;
  try {
    // Notified as any new task ("Task created"), once. A closed issue makes a finished task.
    const done = Boolean(statuses.find((candidate) => candidate.id === status)?.isDone);
    taskId = await ports.tasks.createFromIssue({
      projectId,
      title,
      description,
      status,
      progress: done ? 100 : 0,
      issueUrl,
    });
  } catch (error) {
    await ports.issueLinks.release(projectId, issueUrl);
    throw error;
  }
  await ports.issueLinks.link(projectId, issueUrl, taskId);
  await applied();
  return "processed";
}

/** A GitHub comment's own id, so it is made once, edited and deleted with it. */
const commentExternalId = (payload: GitHubWebhookPayload) =>
  payload.comment?.id === undefined ? null : `github:${payload.comment.id}`;

async function syncGitHubIssueComment(
  projectId: string,
  payload: GitHubWebhookPayload,
  ports: GitHubSyncPorts,
): Promise<SyncOutcome> {
  if (!payload.issue || !payload.comment) return "processed";

  const issueUrl = payload.issue.html_url || "";
  const link = await issueLink(projectId, issueUrl, ports);
  const task = (await ports.tasks.listByGitHubIssueUrl(issueUrl, projectId)).find(
    (candidate) => candidate.projectId === projectId && (!link?.taskId || candidate.id === link.taskId),
  );
  if (!task) return "processed";

  const author = gitHubCommentAuthor(payload.comment.user?.login ?? payload.sender?.login);
  const externalId = commentExternalId(payload);
  if (payload.action === "deleted") {
    if (externalId) await ports.comments.deleteGitHubComment({ taskId: task.id, externalId });
    return "processed";
  }
  // The same rules as a comment written here (`parseCommentBody`): an empty or unfit one is not synced.
  let body: Text;
  try {
    body = gitHubCommentBody(author, payload.comment.body);
  } catch (error) {
    if (error instanceof ApplicationError && error.status === 400) return "invalid_comment";
    throw error;
  }
  // Edited on GitHub: the same comment here (comments synced before ids were kept are left as they are).
  if (payload.action === "edited") {
    if (externalId) await ports.comments.updateGitHubComment({ taskId: task.id, externalId, body });
    return "processed";
  }
  const created = await ports.comments.createGitHubComment({
    id: ports.ids.create(),
    taskId: task.id,
    body,
    externalId,
  });
  // Already synced (a repeat, a retry): not notified again.
  if (!created) return "processed";
  await ports.notifications.notifyProject(task.projectId, {
    title: "GitHub comment synced",
    body: `${author} commented on ${task.title}.`,
    source: "github",
  });
  return "processed";
}

/** The most issues one pull request's text may move: each is a query. */
const maxLinkedIssues = 20;

/**
 * Who may move tasks with a pull request: its author is the repository's owner, a member of its GitHub organization
 * or a collaborator. Anyone else can open one on a public repository, and edit its text until (and after) it is
 * merged, so their pull requests move nothing; GitHub still closes the issues on merge, and that issue event syncs.
 */
const trustedAuthorAssociations = new Set(["OWNER", "MEMBER", "COLLABORATOR"]);

/** Open, ready and still open: review. Merged (the "closed" event, with the text as merged): done. Else nothing. */
function pullRequestState(payload: GitHubWebhookPayload): GitHubState | null {
  const pullRequest = payload.pull_request;
  if (!pullRequest) return null;
  if (payload.action === "closed") return pullRequest.merged ? "done" : null;
  const reviewActions = ["opened", "reopened", "ready_for_review", "edited"];
  if (reviewActions.includes(payload.action ?? "") && pullRequest.state === "open" && !pullRequest.draft) {
    return "review";
  }
  return null;
}

/**
 * A trusted author's pull request moves the tasks of the issues of its own repository that it closes (GitHub's
 * closing keywords), in the project the repository is linked to only. An open pull request never moves a finished
 * task back.
 */
async function syncGitHubPullRequest(
  projectId: string,
  repositoryFullName: string | null,
  payload: GitHubWebhookPayload,
  ports: GitHubSyncPorts,
): Promise<SyncOutcome> {
  const pullRequest = payload.pull_request;
  if (!pullRequest || !repositoryFullName) return "processed";
  if (!trustedAuthorAssociations.has((pullRequest.author_association ?? "").toUpperCase())) return "untrusted_author";
  const state = pullRequestState(payload);
  if (!state) return "processed";

  const linkedIssueUrls = closingIssueUrls(pullRequest.body || "", repositoryFullName).slice(0, maxLinkedIssues);
  for (const issueUrl of linkedIssueUrls) {
    const tasks = (await ports.tasks.listByGitHubIssueUrl(issueUrl, projectId)).filter(
      (task) => task.projectId === projectId,
    );
    for (const task of tasks) {
      // A pull request event older than the last one applied to this issue's task does not undo it.
      const link = await issueLink(projectId, issueUrl, ports);
      if (link?.taskId && link.taskId !== task.id) continue;
      if (link && isOlder(pullRequest.updated_at, link.pullRequestUpdatedAt)) continue;
      const statuses = await ports.statuses.list(projectId);
      // Review is for open work: a finished task stays finished.
      if (state === "review" && statuses.find((candidate) => candidate.id === task.status)?.isDone) continue;
      if (link && pullRequest.updated_at) {
        await ports.issueLinks.markApplied(projectId, issueUrl, "pull_request", pullRequest.updated_at);
      }
      const status = statusForGitHub(statuses, state, task.status);
      if (!status || status === task.status) continue;
      await ports.tasks.update(task.id, { status });
      const name = statuses.find((candidate) => candidate.id === status)?.name ?? status;
      await ports.notifications.notifyProject(projectId, {
        title: "GitHub PR updated linked task",
        body: `${task.title} moved to ${name}.`,
        source: "github",
      });
    }
  }
  return "processed";
}
