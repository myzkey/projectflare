/**
 * What the automation use cases need stored: rules, runs, budgets and the overdue scan's records. The decisions
 * (limits, which stalled run ends how, which task is overdue, which run may be retried) are the core's
 * (`domain/automation`, `usecases/manage-automations`); these only read and write.
 */
import type { AutomationAction, AutomationRule, CountedRule, OverdueScan, OverdueTask } from "../domain/automation";
import type { AutomationQueueMessage } from "./queue";
import type { ProjectAccess } from "./members";

/** A rule's run for one trigger, as stored: its attempt number and the actions it runs (null: the rule's). */
export type AutomationRun = { id: string; attempts: number; actions: AutomationAction[] | null };

/** The status a run ends with. */
export type AutomationRunEnd = "succeeded" | "failed" | "skipped";

/** What `evaluateAutomationsUseCase` reads and writes. */
export type AutomationRunRepository = {
  hasEnabledRules(projectId: string): Promise<boolean>;
  listRules(projectId: string, onlyEnabled?: boolean): Promise<AutomationRule[]>;
  /**
   * Takes up the run for (rule, trigger) again: a failed one (a retry), or a running one whose lease ran out (its
   * worker stopped), as attempt + 1. Null when there is none to take: never run, finished, or running under a lease.
   */
  resumeRun(input: {
    ruleId: string;
    triggerKey: string;
    now: string;
    leaseExpiresAt: string;
  }): Promise<AutomationRun | null>;
  /** Starts the run for (rule, trigger) as attempt 1. Null when the pair already has a run (one write decides). */
  claimRun(input: {
    id: string;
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
  /** Ends the attempt, only if it still holds the run (running, same attempt number). */
  finishRun(runId: string, attempt: number, status: AutomationRunEnd, error: string | null, now: string): Promise<void>;
  /**
   * Ends the run for (rule, trigger) if it stalled (running, lease run out). A run held under a lease is left alone.
   * Whether it should end, and how, is the caller's.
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
   * Counts `amount` actions against every budget, all or none (atomic per budget: concurrent runs cannot both pass
   * one). Null when they fit; otherwise the budget they do not fit in, which is then marked used up.
   */
  reserveBudget(input: {
    projectId: string;
    budgets: { key: string; max: number }[];
    amount: number;
    now: string;
  }): Promise<{ key: string; max: number } | null>;
};

/** A stored rule as it was, to put back if a save must be undone. Only the repository that made it reads it. */
declare const ruleSnapshot: unique symbol;
export type AutomationRuleSnapshot = { readonly [ruleSnapshot]: true };

/** How rules are stored. The limits and what a save resets are `saveAutomationRule`'s. */
export type AutomationRuleStore = {
  listRules(projectId: string, onlyEnabled?: boolean): Promise<AutomationRule[]>;
  /** Every rule of the project, readable or not, as far as the limits count it. */
  countRules(projectId: string): Promise<CountedRule[]>;
  /** The rule as stored, to restore it with `restoreRule`; null when the project has no such rule. */
  snapshotRule(projectId: string, ruleId: string): Promise<AutomationRuleSnapshot | null>;
  /** `now` (the use case's clock time) is the rule's created_at and updated_at. */
  insertRule(rule: AutomationRule, userId: string | null, now: string): Promise<void>;
  /** Writes an existing rule of the project, `now` as its updated_at; false when the project has no such rule. */
  updateRule(rule: AutomationRule, now: string): Promise<boolean>;
  /** Puts the rule back as it was when the snapshot was taken (its own last change time included). */
  restoreRule(ruleId: string, snapshot: AutomationRuleSnapshot): Promise<void>;
  deleteRule(projectId: string, ruleId: string): Promise<boolean>;
  /** Forgets which of the project's tasks the overdue scan already sent: they are sent again. */
  resetOverdueChecks(projectId: string): Promise<void>;
};

export type AutomationRuleRepository = AutomationRuleStore & {
  /** Where the user stands in the project (null: no such project); who may be assigned is the use case's rule. */
  findProjectAccess(projectId: string, userId: string): Promise<ProjectAccess | null>;
  statusExists(projectId: string, statusId: string): Promise<boolean>;
};

/** One run of a project's rules, with what a retry needs (`message`: null for a run from before it was saved). */
export type StoredAutomationRun = {
  id: string;
  ruleId: string;
  status: string;
  message: AutomationQueueMessage | null;
};

/** A run as Recent runs lists it. */
export type AutomationRunSummary = {
  id: string;
  ruleId: string;
  ruleName: string;
  taskId: string | null;
  triggerKey: string;
  status: string;
  attempts: number;
  error: string | null;
  startedAt: string;
  finishedAt: string | null;
};

export type AutomationRunRecords = {
  findRun(projectId: string, runId: string): Promise<StoredAutomationRun | null>;
  /** The project's runs, newest first. */
  listRuns(projectId: string, limit: number): Promise<AutomationRunSummary[]>;
};

/**
 * A run that stalled: running, its lease run out (its worker stopped). `ruleEnabled` is null when the rule is gone;
 * `message` is what to send again: null when none was saved, "unreadable" when it cannot be read.
 */
export type StalledAutomationRun = {
  id: string;
  ruleId: string;
  ruleEnabled: boolean | null;
  attempts: number;
  message: AutomationQueueMessage | null | "unreadable";
};

export type StalledAutomationRuns = {
  /** Every stalled run at `now`, oldest first (by start, then id). */
  listStalledRuns(now: string): Promise<StalledAutomationRun[]>;
  /** Ends these runs with this status and error, each only if it is still stalled. */
  finishStalledRuns(ids: string[], status: "failed" | "skipped", error: string, now: string): Promise<void>;
};

export type OverdueTaskScan = {
  /** The tasks `overdueTaskCriteria` takes for this scan, in its order (the query implements the criteria). */
  listOverdueTasks(scan: OverdueScan): Promise<OverdueTask[]>;
  /** Records the tasks as sent for their due date as they are now. */
  markOverdueChecked(tasks: OverdueTask[], now: string): Promise<void>;
};

export type AutomationBudgetStore = {
  /** Deletes the budgets made before this time. */
  deleteBudgetsBefore(before: Date): Promise<void>;
};

/** Everything the automation use cases store, as one database adapter provides it. */
export type AutomationRepository = AutomationRunRepository &
  AutomationRuleStore &
  AutomationRunRecords &
  StalledAutomationRuns &
  OverdueTaskScan &
  AutomationBudgetStore;

/**
 * Where evaluations go: to a queue (which retries them), or run here, while the cron step has time. `evaluate` never
 * throws: a failure is recorded by the run.
 */
export type AutomationDispatch =
  | {
      kind: "queue";
      /** The most messages one batch takes. */
      batchSize: number;
      send(message: AutomationQueueMessage): Promise<void>;
      sendBatch(messages: AutomationQueueMessage[]): Promise<void>;
    }
  | { kind: "inline"; hasTime(): boolean; evaluate(message: AutomationQueueMessage): Promise<void> };
