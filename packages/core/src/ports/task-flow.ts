import type { AutomationAction, AutomationRule } from "../domain/automation";
import type { CalendarDate, Name } from "../domain/values";
import type { TaskEvent } from "../domain/task-history";
import type { InboxUseCasePorts } from "./inbox";
import type { MemberRepository } from "./members";
import type { NotificationUseCasePorts } from "./notifications";
import type { PluginUseCasePorts } from "./plugins";
import type { AutomationQueueMessage } from "./queue";
import type { TaskCollaborationUseCasePorts } from "./task-collaboration";
import type { TaskCreateInput, TaskUpdateInput, TaskUseCasePorts } from "./tasks";

/** A task to make, as every way in sends it: the category and milestone may be given by name instead of by id. */
export type TaskCreateRequest = TaskCreateInput & {
  categoryName?: string | null;
  milestoneName?: string | null;
  milestoneDueOn?: string | null;
};

/**
 * A change to a task. A key left out keeps the field. `categoryName` / `milestoneName`, when present, set the
 * category or milestone by name (made if missing; an empty name clears it), unless its id is present too.
 */
export type TaskUpdateRequest = TaskUpdateInput & {
  categoryName?: string | null;
  milestoneName?: string | null;
};

/** Categories, milestones and owners, looked up for a request that names them. */
export type TaskReferences = {
  projectOfTask(taskId: string): Promise<string | null>;
  /** The project's categories, ids and names only: which one a name means is the domain's (`findByName`). */
  categories(projectId: string): Promise<{ id: string; name: string }[]>;
  /** The project's milestones, ids and names only. */
  milestones(projectId: string): Promise<{ id: string; name: string }[]>;
  /**
   * The id of the project's category named exactly `name`, made if there is none, in one step: two requests that
   * make it at once both get the same one. Whether a new one is wanted, and its name, are decided by the use case;
   * this only stores. One that is made gets `now` (the use case's clock time) as its created_at / updated_at.
   * Null where nothing is stored (the demo).
   */
  categoryIdByName(projectId: string, name: Name, now: string): Promise<string | null>;
  /** The same for a milestone; `dueOn` is only given to one that is made. */
  milestoneIdByName(projectId: string, name: Name, dueOn: CalendarDate | null, now: string): Promise<string | null>;
};

/**
 * Asks for the work that follows a saved change (automations, inboxes, plugin hooks, notifications). The change
 * was written with a record of that work, so this never throws: what cannot be sent now is sent again later.
 */
export type TaskFollowUps = { request(events: TaskEvent[]): Promise<void> };

export type TaskFlowPorts = TaskUseCasePorts & {
  /** Checks that an assignee is a member of the project; null where there are no members (the demo). */
  members: Pick<MemberRepository, "findProjectAccess"> | null;
  references: TaskReferences;
  followUps: TaskFollowUps;
};

/** A change to several tasks of a project: where each task belongs, and how one task is changed. */
export type BulkTaskUpdatePorts<T> = {
  /** The project of each task found; null where nothing is stored (the demo), where every task is the project's. */
  projectsOfTasks: ((taskIds: string[]) => Promise<Map<string, string>>) | null;
  /** Changes one task as a change of its own (`updateTaskFlowUseCase`: history, automations, notifications). */
  updateTask(taskId: string, request: TaskUpdateRequest): Promise<T>;
};

export type CommentFlowPorts = TaskCollaborationUseCasePorts & {
  /** Where a new comment is announced (inboxes, the project's channels); null where nothing is (the demo). */
  notify: { inbox: InboxUseCasePorts; project: NotificationUseCasePorts } | null;
  log: { error(error: unknown): void };
};

/** A rule's run for one trigger, as stored: its attempt number and the actions it runs (null: the rule's). */
export type AutomationRun = { id: string; attempts: number; actions: AutomationAction[] | null };

export type AutomationRunRepository = {
  hasEnabledRules(projectId: string): Promise<boolean>;
  listRules(projectId: string, onlyEnabled?: boolean): Promise<AutomationRule[]>;
  resumeRun(input: {
    ruleId: string;
    triggerKey: string;
    now: string;
    leaseExpiresAt: string;
  }): Promise<AutomationRun | null>;
  claimRun(input: {
    ruleId: string;
    projectId: string;
    taskId: string;
    triggerKey: string;
    now: string;
    leaseExpiresAt: string;
    actions: AutomationAction[];
    message: AutomationQueueMessage;
  }): Promise<AutomationRun | null>;
  finishedActions(runId: string): Promise<Set<number>>;
  finishAction(runId: string, actionIndex: number, now: string): Promise<void>;
  finishRun(
    runId: string,
    attempt: number,
    status: "succeeded" | "failed" | "skipped",
    error: string | null,
    now: string,
  ): Promise<void>;
  /**
   * Ends the run for (rule, trigger) if it stalled (running, lease run out) and cannot go on: its rule is off or
   * gone, or its task is gone or moved. A run held under a lease is left alone.
   */
  finishStalledRun(input: {
    ruleId: string;
    triggerKey: string;
    status: "failed" | "skipped";
    error: string;
    now: string;
  }): Promise<void>;
  /** Whether any of these budgets (`automationBudgetsFor`) was used up: no more runs start for them. */
  budgetSpent(keys: string[]): Promise<boolean>;
  /**
   * Counts `amount` actions against every budget, all or none. Null when they fit; otherwise the budget they do
   * not fit in, which is then marked used up.
   */
  reserveBudget(input: {
    projectId: string;
    budgets: { key: string; max: number }[];
    amount: number;
    now: string;
  }): Promise<{ key: string; max: number } | null>;
};

export type AutomationPorts = {
  automations: AutomationRunRepository;
  /** Actions change tasks through the same flow as people. */
  flow: TaskFlowPorts;
  notifications: NotificationUseCasePorts;
  webhooks: { post(url: string, body: unknown, headers: Record<string, string>): Promise<void> };
};

export type TaskFollowUpPorts = {
  automation: AutomationPorts;
  notifications: NotificationUseCasePorts;
  /** `exists`: whether a notification with this id was made (the assignee is told once). */
  inbox: InboxUseCasePorts & { exists(id: string): Promise<boolean> };
  plugins: PluginUseCasePorts & { workspaceOfProject(projectId: string): Promise<string | null> };
};
