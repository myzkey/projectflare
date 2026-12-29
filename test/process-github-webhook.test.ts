import { describe, expect, it, vi } from "vitest";
import {
  processGitHubWebhookUseCase,
  statusForGitHub,
} from "../packages/core/src/application/usecases/process-github-webhook";
import { closingIssueUrls } from "../packages/core/src/domain/github";
import type { TaskStatusDefinition } from "../packages/core/src/domain/task";
import type { GitHubIssueLink, GitHubSyncPorts, GitHubTaskRecord } from "../packages/core/src/ports/github-sync";

/** A project with its own statuses: none of them has the ids "todo" or "done". */
const status = (id: string, position: number, flags: { done?: boolean; archived?: boolean; review?: boolean } = {}) =>
  ({
    id,
    projectId: "project_1",
    name: id.toUpperCase(),
    color: "#64748b",
    position,
    isDone: Boolean(flags.done),
    isArchived: Boolean(flags.archived),
    isReview: Boolean(flags.review),
  }) as TaskStatusDefinition;
const customStatuses = [
  status("st_old_done", 0, { done: true, archived: true }),
  status("st_backlog", 1),
  status("st_doing", 2),
  status("st_shipped", 3, { done: true }),
];

function createPorts(
  options: {
    projectId?: string | null;
    task?: GitHubTaskRecord | null;
    tasks?: GitHubTaskRecord[];
    statuses?: TaskStatusDefinition[];
  } = {},
) {
  const createdTasks: unknown[] = [];
  const updatedTasks: unknown[] = [];
  const comments: unknown[] = [];
  const notifications: unknown[] = [];
  const processedEvents: unknown[] = [];
  let task = options.task ?? null;
  // In memory, as the database keeps them: one link per project and issue.
  const links = new Map<string, GitHubIssueLink>();
  const key = (projectId: string, issueUrl: string) => `${projectId} ${issueUrl}`;

  const ports: GitHubSyncPorts = {
    ids: { create: vi.fn(() => `id_${createdTasks.length + comments.length + 1}`) },
    projects: {
      findIdByRepositoryFullName: vi.fn(async () =>
        Object.hasOwn(options, "projectId") ? options.projectId || null : "project_1",
      ),
    },
    clock: { now: () => "2026-12-01T00:00:00.000Z" },
    webhookEvents: {
      transition: vi.fn(async (eventId, { set }) => {
        processedEvents.push(
          set.error ? { eventId, status: set.status, reason: set.error } : { eventId, status: set.status },
        );
        return true;
      }),
    },
    statuses: { list: vi.fn(async () => options.statuses ?? customStatuses) },
    tasks: {
      listByGitHubIssueUrl: vi.fn(async () => options.tasks ?? (task ? [task] : [])),
      createFromIssue: vi.fn(async (input) => {
        createdTasks.push(input);
        task = { id: "tsk_issue", projectId: input.projectId, title: input.title, status: input.status };
        return task.id;
      }),
      update: vi.fn(async (id, patch) => {
        updatedTasks.push({ id, ...patch });
      }),
    },
    issueLinks: {
      find: vi.fn(async (projectId, issueUrl) => links.get(key(projectId, issueUrl)) ?? null),
      claim: vi.fn(async (projectId, issueUrl) => {
        if (links.has(key(projectId, issueUrl))) return false;
        links.set(key(projectId, issueUrl), { taskId: null, issueUpdatedAt: null, pullRequestUpdatedAt: null });
        return true;
      }),
      release: vi.fn(async (projectId, issueUrl) => void links.delete(key(projectId, issueUrl))),
      link: vi.fn(async (projectId, issueUrl, taskId) => {
        const link = links.get(key(projectId, issueUrl));
        links.set(key(projectId, issueUrl), {
          taskId,
          issueUpdatedAt: link?.issueUpdatedAt ?? null,
          pullRequestUpdatedAt: link?.pullRequestUpdatedAt ?? null,
        });
      }),
      markApplied: vi.fn(async (projectId, issueUrl, kind, updatedAt) => {
        const link = links.get(key(projectId, issueUrl));
        if (!link) return;
        if (kind === "issue") link.issueUpdatedAt = updatedAt;
        else link.pullRequestUpdatedAt = updatedAt;
      }),
    },
    comments: {
      createGitHubComment: vi.fn(async (input) => {
        comments.push(input);
        return true;
      }),
      updateGitHubComment: vi.fn(async () => {}),
      deleteGitHubComment: vi.fn(async () => {}),
    },
    notifications: {
      notifyProject: vi.fn(async (_projectId, input) => {
        notifications.push(input);
      }),
    },
  };

  return { ports, createdTasks, updatedTasks, comments, notifications, processedEvents };
}

const issueEvent = (issue: Record<string, unknown>) => ({
  eventId: "event_1",
  eventName: "issues",
  repositoryFullName: "owner/repo",
  payload: { issue: { html_url: "https://github.com/owner/repo/issues/12", ...issue } },
});
/** By a member of the repository's organization unless the test says otherwise. */
const pullRequestEvent = (pullRequest: Record<string, unknown>, action = "opened") => ({
  eventId: "event_5",
  eventName: "pull_request",
  repositoryFullName: "owner/repo",
  payload: {
    action,
    pull_request: {
      body: "Closes https://github.com/owner/repo/issues/16",
      author_association: "MEMBER",
      ...pullRequest,
    },
  },
});
const mergedEvent = (pullRequest: Record<string, unknown> = {}) =>
  pullRequestEvent({ state: "closed", merged: true, ...pullRequest }, "closed");
const doingTask = { id: "task_1", projectId: "project_1", title: "Linked task", status: "st_doing" };

describe("closingIssueUrls", () => {
  const url = (number: number) => `https://github.com/Owner/Repo/issues/${number}`;

  it("reads GitHub's closing keywords for the repository's own issues", () => {
    expect(
      closingIssueUrls(
        [
          "Fixes #1, closes owner/repo#2 and RESOLVED: https://github.com/owner/repo/issues/3.",
          "fix #4 close #5 resolve #6 fixed #7",
          "Fixes #1 again",
        ].join("\n"),
        "Owner/Repo",
      ),
    ).toEqual([1, 2, 3, 4, 5, 6, 7].map(url));
  });

  it("leaves out other repositories, references without a keyword, and text hidden in comments or code", () => {
    const text = [
      "Fixes https://github.com/owner/private/issues/1 and other/repo#2",
      "See https://github.com/owner/repo/issues/3 and #4; prefixes #5",
      "<!-- Fixes #6 -->",
      "<!--",
      "Closes #7",
      "-->",
      "`Fixes #8`",
      "```",
      "Fixes #9",
      "```",
      "~~~~md",
      "Fixes #10",
      "~~~",
      "still code: Fixes #11",
      "~~~~",
      "Fixes #12abc, Fixes #13",
      "<!-- an unterminated comment hides the rest: Fixes #14",
    ].join("\n");
    expect(closingIssueUrls(text, "Owner/Repo")).toEqual([url(13)]);
    expect(closingIssueUrls("```\nFixes #1", "owner/repo")).toEqual([]);
  });
});

describe("statusForGitHub", () => {
  it("finds the project's own statuses by kind, skipping archived ones", () => {
    expect(statusForGitHub(customStatuses, "done", null)).toBe("st_shipped");
    expect(statusForGitHub(customStatuses, "open", null)).toBe("st_backlog");
    // Open work stays where it is; a finished task goes back to the first open status.
    expect(statusForGitHub(customStatuses, "open", "st_doing")).toBe("st_doing");
    expect(statusForGitHub(customStatuses, "open", "st_shipped")).toBe("st_backlog");
    // Without a status flagged as review, review is open work, even if one has the id "review".
    expect(statusForGitHub(customStatuses, "review", "st_doing")).toBe("st_doing");
    expect(statusForGitHub([...customStatuses, status("review", 4)], "review", "st_doing")).toBe("st_doing");
    // The first open status flagged as review, whatever its id; archived or done ones are skipped.
    const flagged = [
      ...customStatuses,
      status("st_old_review", 4, { review: true, archived: true }),
      status("st_qa", 6, { review: true }),
      status("st_pruefung", 5, { review: true }),
    ];
    expect(statusForGitHub(flagged, "review", "st_doing")).toBe("st_pruefung");
    expect(statusForGitHub([status("st_backlog", 1)], "done", "st_backlog")).toBeUndefined();
  });
});

describe("processGitHubWebhookUseCase", () => {
  it("creates a task from a new issue in the project's first open status", async () => {
    const { ports, createdTasks, notifications, processedEvents } = createPorts();

    await processGitHubWebhookUseCase(
      issueEvent({ number: 12, title: "Fix sync", body: "Body", state: "open" }),
      ports,
    );

    expect(createdTasks).toContainEqual(
      expect.objectContaining({ projectId: "project_1", title: "Fix sync", status: "st_backlog", progress: 0 }),
    );
    // Created as any task (its own "Task created" notification): no second one here.
    expect(notifications).toEqual([]);
    expect(processedEvents).toContainEqual({ eventId: "event_1", status: "processed" });
  });

  it("creates a closed issue as done", async () => {
    const { ports, createdTasks } = createPorts();
    await processGitHubWebhookUseCase(issueEvent({ title: "Old bug", state: "closed" }), ports);
    expect(createdTasks).toContainEqual(expect.objectContaining({ status: "st_shipped", progress: 100 }));
  });

  it("marks unmatched repositories without side effects", async () => {
    const { ports, createdTasks, notifications, processedEvents } = createPorts({ projectId: null });

    await processGitHubWebhookUseCase(issueEvent({ title: "No project" }), ports);

    expect(createdTasks).toHaveLength(0);
    expect(notifications).toHaveLength(0);
    expect(processedEvents).toContainEqual({ eventId: "event_1", status: "skipped", reason: "no_project_match" });
  });

  it("syncs GitHub comments to an existing task", async () => {
    const { ports, comments, notifications } = createPorts({
      task: { id: "task_1", projectId: "project_1", title: "Linked issue", status: "st_doing" },
    });

    await processGitHubWebhookUseCase(
      {
        eventId: "event_3",
        eventName: "issue_comment",
        repositoryFullName: "owner/repo",
        payload: {
          issue: { html_url: "https://github.com/owner/repo/issues/14" },
          comment: { body: "Looks good", user: { login: "octocat" } },
        },
      },
      ports,
    );

    expect(comments).toContainEqual(expect.objectContaining({ taskId: "task_1", body: "[GitHub:octocat] Looks good" }));
    expect(notifications).toContainEqual(expect.objectContaining({ title: "GitHub comment synced" }));
  });

  it("moves a task to the project's done status when its issue closes", async () => {
    const { ports, updatedTasks, notifications } = createPorts({
      task: { id: "task_1", projectId: "project_1", title: "Old title", status: "st_doing" },
    });

    await processGitHubWebhookUseCase(issueEvent({ title: "Closed issue", body: "Done now", state: "closed" }), ports);

    expect(updatedTasks).toEqual([
      { id: "task_1", title: "Closed issue", description: "Done now", status: "st_shipped" },
    ]);
    expect(notifications).toContainEqual(expect.objectContaining({ title: "GitHub issue updated" }));
  });

  it("keeps the status of work in progress when an open issue is edited", async () => {
    const { ports, updatedTasks } = createPorts({
      task: { id: "task_1", projectId: "project_1", title: "Spec", status: "st_doing" },
    });
    await processGitHubWebhookUseCase(issueEvent({ title: "Spec, renamed", state: "open" }), ports);
    expect(updatedTasks).toContainEqual(expect.objectContaining({ title: "Spec, renamed", status: "st_doing" }));
  });

  it("moves linked tasks to review while a pull request is open, when the project has a review status", async () => {
    const { ports, updatedTasks, notifications } = createPorts({
      task: { id: "task_1", projectId: "project_1", title: "Linked task", status: "st_doing" },
      statuses: [...customStatuses, status("review", 4, { review: true })],
    });

    await processGitHubWebhookUseCase(pullRequestEvent({ state: "open" }), ports);

    expect(updatedTasks).toEqual([{ id: "task_1", status: "review" }]);
    expect(ports.tasks.listByGitHubIssueUrl).toHaveBeenCalledWith(
      "https://github.com/owner/repo/issues/16",
      "project_1",
    );
    expect(notifications).toContainEqual(
      expect.objectContaining({ title: "GitHub PR updated linked task", body: "Linked task moved to REVIEW." }),
    );
  });

  it("marks linked tasks done when the pull request is merged, and not when it is closed unmerged", async () => {
    const merged = createPorts({
      task: { id: "task_1", projectId: "project_1", title: "Merged task", status: "st_doing" },
    });
    await processGitHubWebhookUseCase(mergedEvent(), merged.ports);
    expect(merged.updatedTasks).toEqual([{ id: "task_1", status: "st_shipped" }]);

    const abandoned = createPorts({
      task: { id: "task_1", projectId: "project_1", title: "Abandoned task", status: "st_doing" },
    });
    await processGitHubWebhookUseCase(pullRequestEvent({ state: "closed", merged: false }, "closed"), abandoned.ports);
    expect(abandoned.updatedTasks).toEqual([]);
    expect(abandoned.notifications).toEqual([]);
  });

  it.each([["CONTRIBUTOR"], ["FIRST_TIME_CONTRIBUTOR"], ["NONE"], [undefined]])(
    "moves nothing for a pull request by an author who is %s, merged or not",
    async (author) => {
      const { ports, updatedTasks, notifications, processedEvents } = createPorts({
        task: doingTask,
        statuses: [...customStatuses, status("review", 4, { review: true })],
      });
      // An outsider's merged pull request: the text may have changed after the review (auto-merge) or hide links.
      await processGitHubWebhookUseCase(mergedEvent({ author_association: author }), ports);
      await processGitHubWebhookUseCase(pullRequestEvent({ state: "open", author_association: author }), ports);
      expect(updatedTasks).toEqual([]);
      expect(notifications).toEqual([]);
      expect(ports.tasks.listByGitHubIssueUrl).not.toHaveBeenCalled();
      expect(processedEvents).toContainEqual({
        eventId: "event_5",
        status: "skipped",
        reason: "untrusted_pull_request_author",
      });
    },
  );

  it("ignores issues of other repositories, even ones the organization links to another project", async () => {
    const { ports, updatedTasks } = createPorts({ task: doingTask });
    await processGitHubWebhookUseCase(
      mergedEvent({
        body: "Fixes https://github.com/owner/private/issues/1\nCloses owner/private#2\nResolves other/repo#3",
      }),
      ports,
    );
    expect(ports.tasks.listByGitHubIssueUrl).not.toHaveBeenCalled();
    expect(updatedTasks).toEqual([]);
  });

  it("moves the linked project's task only, not another project's task linked to the same issue", async () => {
    const { ports, updatedTasks, notifications } = createPorts({
      tasks: [{ ...doingTask, id: "task_other", projectId: "project_2" }, doingTask],
    });
    await processGitHubWebhookUseCase(mergedEvent(), ports);
    expect(updatedTasks).toEqual([{ id: "task_1", status: "st_shipped" }]);
    expect(notifications).toHaveLength(1);
    expect(ports.statuses.list).not.toHaveBeenCalledWith("project_2");
  });

  it("ignores links hidden in HTML comments or code, and links without a closing keyword", async () => {
    const { ports, updatedTasks } = createPorts({ task: doingTask });
    for (const body of [
      "Tidy up <!-- Fixes https://github.com/owner/repo/issues/16 -->",
      "```\nFixes #16\n```",
      "Mentions `Fixes #16`",
      "Related to https://github.com/owner/repo/issues/16",
    ]) {
      await processGitHubWebhookUseCase(mergedEvent({ body }), ports);
    }
    expect(updatedTasks).toEqual([]);

    await processGitHubWebhookUseCase(mergedEvent({ body: "Fixes #16" }), ports);
    expect(updatedTasks).toEqual([{ id: "task_1", status: "st_shipped" }]);
  });

  it("ignores a merged pull request's later events, such as its text edited after the merge", async () => {
    const { ports, updatedTasks } = createPorts({ task: doingTask });
    for (const action of ["edited", "labeled", "synchronize", "reopened"]) {
      await processGitHubWebhookUseCase(pullRequestEvent({ state: "closed", merged: true }, action), ports);
    }
    expect(updatedTasks).toEqual([]);
  });

  it("never moves a finished task back because of an open pull request", async () => {
    for (const statuses of [customStatuses, [...customStatuses, status("review", 4, { review: true })]]) {
      const { ports, updatedTasks, notifications } = createPorts({
        task: { ...doingTask, status: "st_shipped" },
        statuses,
      });
      for (const action of ["opened", "reopened", "ready_for_review", "edited"]) {
        await processGitHubWebhookUseCase(pullRequestEvent({ state: "open" }, action), ports);
      }
      expect(updatedTasks).toEqual([]);
      expect(notifications).toEqual([]);
    }
  });

  it("waits for a draft to be ready for review", async () => {
    const { ports, updatedTasks } = createPorts({
      task: doingTask,
      statuses: [...customStatuses, status("review", 4, { review: true })],
    });
    await processGitHubWebhookUseCase(pullRequestEvent({ state: "open", draft: true }), ports);
    expect(updatedTasks).toEqual([]);
    await processGitHubWebhookUseCase(pullRequestEvent({ state: "open", draft: false }, "ready_for_review"), ports);
    expect(updatedTasks).toEqual([{ id: "task_1", status: "review" }]);
  });

  it("ignores issue comments when no linked task exists", async () => {
    const { ports, comments, notifications } = createPorts({ task: null });

    await processGitHubWebhookUseCase(
      {
        eventId: "event_7",
        eventName: "issue_comment",
        repositoryFullName: "owner/repo",
        payload: {
          issue: { html_url: "https://github.com/owner/repo/issues/18" },
          comment: { body: "No local task" },
          sender: { login: "sender" },
        },
      },
      ports,
    );

    expect(comments).toHaveLength(0);
    expect(notifications).toHaveLength(0);
  });
});
