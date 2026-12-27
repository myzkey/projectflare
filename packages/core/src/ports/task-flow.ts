import type { AutomationAction, AutomationRule } from "../domain/automation";
import type { CalendarDate } from "../domain/values";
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
  /**
   * The project's category with this name, made if missing; null for no name. The name is checked by the caller
   * (`parseCategoryName`; the CSV import checks its rows): this only looks up and stores.
   */
  categoryIdByName(projectId: string, name: string | null | undefined): Promise<string | null>;
  /** The project's milestone with this name, made if missing (with the due date); null for no name. As above. */
  milestoneIdByName(
    projectId: string,
    name: string | null | undefined,
    dueOn: CalendarDate | null | undefined,
  ): Promise<string | null>;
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
