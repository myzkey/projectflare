import { describe, expect, it, vi } from "vitest";
import { evaluateAutomationsUseCase } from "../packages/core/src/application/usecases/run-automations";
import {
  createTaskCommentFlowUseCase,
  createTaskFlowUseCase,
  updateTaskFlowUseCase,
} from "../packages/core/src/application/usecases/task-flow";
import type { AutomationRule } from "../packages/core/src/domain/automation";
import type { Task } from "../packages/core/src/domain/task";
import type { TaskEvent } from "../packages/core/src/domain/task-history";
import type { InboxUseCasePorts } from "../packages/core/src/ports/inbox";
import type { NotificationUseCasePorts } from "../packages/core/src/ports/notifications";
import type { AutomationRun } from "../packages/core/src/ports/automation";
import type { AutomationPorts, CommentFlowPorts, TaskFlowPorts } from "../packages/core/src/ports/task-flow";
import type { TaskUpdatePatch } from "../packages/core/src/ports/tasks";

const now = "2026-12-26T00:00:00.000Z";
const status = (id: string, position: number, isDone = false) => ({
  id,
  projectId: "prj",
  name: id,
  color: "#64748b",
  position,
  isDone,
  isArchived: false,
  isReview: false,
  createdAt: now,
  updatedAt: now,
});

/** Task flow ports in memory: every follow-up request is kept, and "member" is the project's only member. */
function flowPorts(existing: { categories?: { id: string; name: string }[] } = {}) {
  let next = 0;
  const tasks = new Map<string, Task>();
  const followUps: TaskEvent[][] = [];
  const ports: TaskFlowPorts = {
    ids: { create: () => `id_${++next}` },
    clock: { now: () => now },
    tasks: {
      listByProjectId: async () => [...tasks.values()],
      taskChangeState: async () => null,
      listChangedSince: async () => [],
      treeAround: async () => [...tasks.values()],
      listAround: async () => [],
      listByProjectIds: async () => [...tasks.values()],
      figuresByProject: async () => [],
      search: async () => [],
      findById: async (id) => tasks.get(id) ?? null,
      findByKey: async () => null,
      findByKeys: async () => [],
      count: async () => tasks.size,
      create: async (task) => {
        tasks.set(task.id, task);
        return { ok: true } as const;
      },
      update: async (id, patch: Partial<TaskUpdatePatch>, _events, guard) => {
        const task = tasks.get(id);
        if (!task || Number(task.version ?? 1) !== guard.version) return false;
        tasks.set(id, { ...task, ...patch, version: guard.version + 1 } as Task);
        return true;
      },
      treeVersion: async () => 0,
      listStatuses: async () => [status("todo", 1), status("done", 2, true)],
      taxonomyBelongsToProject: async () => true,
      createStatus: async () => true,
      updateStatus: async () => undefined,
    },
    members: {
      findProjectAccess: async (_projectId, userId) =>
        userId === "member" ? { workspaceId: "ws", workspaceRole: "member", projectRole: "editor" } : null,
    },
    references: {
      projectOfTask: async (taskId) => tasks.get(taskId)?.projectId ?? null,
      categories: async () => existing.categories ?? [],
      milestones: async () => [],
      categoryIdByName: vi.fn(async (_projectId: string, name: string) => `cat_${name}`),
      milestoneIdByName: vi.fn(async (_projectId: string, name: string) => `ms_${name}`),
    },
    followUps: {
      request: async (events) => {
        followUps.push(events);
      },
      requestAll: async (changes) => {
        followUps.push(...changes);
      },
    },
  };
  return { ports, tasks, followUps };
}

function notificationPorts() {
  const made: { id: string; title: string; body: string; source: string }[] = [];
  const ports: NotificationUseCasePorts = {
    ids: { create: () => `ntf_${made.length + 1}` },
    clock: { now: () => now },
    notifications: {
      listChannels: async () => [],
      createChannel: async () => undefined,
      deleteChannel: async () => false,
      listNotifications: async () => [],
      createNotification: async (notification) => {
        made.push(notification);
      },
    },
    delivery: { send: async () => undefined },
  };
  return { ports, made };
}

describe("task flows", () => {
  it("creates a task, resolving names and checking the assignee, then asks for its follow-ups", async () => {
    const { ports, tasks, followUps } = flowPorts();
    const task = await createTaskFlowUseCase(
      { projectId: "prj", title: "Write docs", categoryName: "Docs", milestoneName: "v1", assigneeUserId: "member" },
      ports,
    );
    expect(task).toMatchObject({ categoryId: "cat_Docs", milestoneId: "ms_v1", assigneeUserId: "member" });
    expect(tasks.get(task.id)).toBeDefined();
    expect(followUps).toHaveLength(1);
    expect(followUps[0].map((event) => event.field)).toContain("created");
  });

  it("refuses an assignee outside the project before anything is saved or followed up", async () => {
    const { ports, tasks, followUps } = flowPorts();
    await expect(
      createTaskFlowUseCase({ projectId: "prj", title: "Write docs", assigneeUserId: "stranger" }, ports),
    ).rejects.toMatchObject({ code: "assignee_not_member", status: 400 });
    expect(tasks.size).toBe(0);
    expect(followUps).toEqual([]);
  });

  it("updates by category name unless an id is given, and passes the change on with its events", async () => {
    const { ports, followUps } = flowPorts();
    const task = await createTaskFlowUseCase({ projectId: "prj", title: "Write docs" }, ports);
    const byName = await updateTaskFlowUseCase(task.id, { categoryName: "Docs", status: "done" }, ports);
    expect(byName).toMatchObject({ categoryId: "cat_Docs", status: "done" });
    const byId = await updateTaskFlowUseCase(task.id, { categoryId: null, categoryName: "Ignored" }, ports);
    expect(byId.categoryId).toBeNull();
    expect(ports.references.categoryIdByName).not.toHaveBeenCalledWith("prj", "Ignored");
    expect(followUps).toHaveLength(3);
    expect(followUps[1].map((event) => event.field).sort()).toEqual(["category_id", "progress", "status"]);
  });

  it("makes no category or milestone for a task that is refused", async () => {
    const { ports, tasks } = flowPorts();
    const refused = [
      { title: "x".repeat(501) },
      { title: "Bad dates", startsOn: "2026-12-10", dueOn: "2026-12-01" },
      { title: "Bad status", status: "nope" },
      { title: "Bad priority", priority: "urgent!" },
      { title: "Bad link", externalUrl: "javascript:alert(1)" },
      { title: "Stranger", assigneeUserId: "stranger" },
      { title: "No parent", parentTaskId: "missing" },
    ];
    for (const input of refused) {
      await expect(
        createTaskFlowUseCase({ projectId: "prj", categoryName: "Docs", milestoneName: "v1", ...input }, ports),
      ).rejects.toMatchObject({ status: expect.any(Number) });
    }
    expect(ports.references.categoryIdByName).not.toHaveBeenCalled();
    expect(ports.references.milestoneIdByName).not.toHaveBeenCalled();
    expect(tasks.size).toBe(0);

    const task = await createTaskFlowUseCase({ projectId: "prj", title: "Fine" }, ports);
    await expect(
      updateTaskFlowUseCase(task.id, { categoryName: "Docs", dueOn: "2026-12-01", startsOn: "2026-12-10" }, ports),
    ).rejects.toMatchObject({ code: "due_before_start" });
    await expect(updateTaskFlowUseCase(task.id, { milestoneName: "v1", status: "nope" }, ports)).rejects.toMatchObject({
      code: "task_status_not_found",
    });
    await expect(updateTaskFlowUseCase("missing", { categoryName: "Docs" }, ports)).rejects.toMatchObject({
      code: "task_not_found",
    });
    expect(ports.references.categoryIdByName).not.toHaveBeenCalled();
    expect(ports.references.milestoneIdByName).not.toHaveBeenCalled();
  });

  it("uses the project's category whose name differs only by case instead of making another", async () => {
    const { ports } = flowPorts({ categories: [{ id: "cat_design", name: "Design" }] });
    const task = await createTaskFlowUseCase({ projectId: "prj", title: "Logo", categoryName: " design " }, ports);
    expect(task.categoryId).toBe("cat_design");
    expect(ports.references.categoryIdByName).not.toHaveBeenCalled();
  });

  it("adds a comment, tells the project, and only logs an inbox that fails", async () => {
    const notifications = notificationPorts();
    const inboxError = new Error("inbox down");
    const log = vi.fn();
    const ports: CommentFlowPorts = {
      ids: { create: () => "cmt_1" },
      clock: { now: () => now },
      collaboration: {
        listProjectDependencies: async () => [],
        listProjectDependencyEdges: async () => [],
        listTaskDependencies: async () => [],
        listDependenciesAround: async () => [],
        dependencyVersion: async () => 0,
        createDependency: async () => true,
        findTaskProjectId: async () => "prj",
        listComments: async () => [],
        createComment: async () => undefined,
        findComment: async () => null,
        updateComment: async () => undefined,
        addCommentReaction: async () => undefined,
        removeCommentReaction: async () => undefined,
        findTaskWorkspaceId: async () => null,
        findTaskNotificationTarget: async () => ({ projectId: "prj", title: "Write docs" }),
      },
      customEmojis: { findById: async () => null },
      notify: {
        inbox: {
          ids: { create: () => "inb_1" },
          clock: { now: () => now },
          inbox: { findTask: async () => Promise.reject(inboxError) },
        } as unknown as InboxUseCasePorts,
        project: notifications.ports,
      },
      log: { error: log },
    };
    const comment = await createTaskCommentFlowUseCase(
      { taskId: "tsk", author: { id: "member", name: "Mina" }, body: " Looks good " },
      ports,
    );
    expect(comment).toMatchObject({ id: "cmt_1", body: "Looks good" });
    expect(log).toHaveBeenCalledWith(inboxError);
    expect(notifications.made).toEqual([
      expect.objectContaining({ title: "Task comment added", body: "Mina commented on Write docs." }),
    ]);
  });
});

describe("automation evaluation", () => {
  const rule: AutomationRule = {
    id: "rule_1",
    projectId: "prj",
    name: "Close and tell",
    enabled: true,
    trigger: { type: "task.created" },
    conditions: [],
    actions: [
      { type: "set_status", status: "done" },
      { type: "webhook", url: "https://hooks.example/close" },
    ],
    cascade: false,
  } as AutomationRule;

  function automationPorts(flow: TaskFlowPorts) {
    const finished: number[] = [];
    const runs: { status: string; error: string | null }[] = [];
    const posted: { url: string; headers: Record<string, string> }[] = [];
    const ports: AutomationPorts = {
      automations: {
        hasEnabledRules: async () => true,
        listRules: async () => [rule],
        resumeRun: async () => null,
        claimRun: async (input): Promise<AutomationRun> => ({ id: "run_1", attempts: 1, actions: input.actions }),
        finishedActions: async () => new Set(),
        finishAction: async (_runId, index) => {
          finished.push(index);
        },
        finishRun: async (_runId, _attempt, status, error) => {
          runs.push({ status, error });
        },
        finishStalledRun: async () => {},
        budgetSpent: async () => false,
        reserveBudget: async () => null,
      },
      flow,
      notifications: notificationPorts().ports,
      webhooks: {
        post: async (url, _body, headers) => {
          posted.push({ url, headers });
        },
      },
    };
    return { ports, finished, runs, posted };
  }

  it("changes the task through the task flow, as the automation, then calls the webhook once per action", async () => {
    const { ports: flow, followUps } = flowPorts();
    const task = await createTaskFlowUseCase({ projectId: "prj", title: "Write docs" }, flow);
    const { ports, finished, runs, posted } = automationPorts(flow);
    await evaluateAutomationsUseCase(
      {
        type: "automation.evaluate",
        projectId: "prj",
        taskId: task.id,
        trigger: { kind: "events", events: followUps[0] },
      },
      ports,
    );
    expect((await flow.tasks.findById(task.id))?.status).toBe("done");
    expect(followUps.at(-1)?.[0]).toMatchObject({
      actorType: "automation",
      source: "automation",
      operationId: "auto_run_1",
      // The change it came from: the chain's budget is counted against it.
      rootOperationId: followUps[0][0].operationId,
    });
    expect(posted).toEqual([{ url: "https://hooks.example/close", headers: { "idempotency-key": "run_1:1" } }]);
    expect(finished).toEqual([0, 1]);
    expect(runs).toEqual([{ status: "succeeded", error: null }]);
  });

  it("records a failed action on the run and throws, so the queue tries again", async () => {
    const { ports: flow, followUps } = flowPorts();
    const task = await createTaskFlowUseCase({ projectId: "prj", title: "Write docs" }, flow);
    const { ports, finished, runs } = automationPorts(flow);
    ports.webhooks.post = async () => Promise.reject(new Error("receiver down"));
    await expect(
      evaluateAutomationsUseCase(
        {
          type: "automation.evaluate",
          projectId: "prj",
          taskId: task.id,
          trigger: { kind: "events", events: followUps[0] },
        },
        ports,
      ),
    ).rejects.toThrow("Close and tell: receiver down");
    expect(finished).toEqual([0]);
    expect(runs).toEqual([{ status: "failed", error: "receiver down" }]);
  });
});
