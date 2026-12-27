import type { Task } from "../domain/task";
import type { CalendarDate, Name } from "../domain/values";
import type { TaskEvent } from "../domain/task-history";
import type { AutomationRunRepository } from "./automation";
import type { InboxUseCasePorts } from "./inbox";
import type { MemberRepository } from "./members";
import type { NotificationUseCasePorts } from "./notifications";
import type { PluginUseCasePorts } from "./plugins";
import type { TaskCollaborationUseCasePorts } from "./task-collaboration";
import type { BulkTaskRepository, TaskCreateInput, TaskUpdateInput, TaskUseCasePorts } from "./tasks";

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
export type TaskFollowUps = {
  request(events: TaskEvent[]): Promise<void>;
  /** The same for several saved changes (a bulk change, an import), sent on together: one list of events each. */
  requestAll(changes: TaskEvent[][]): Promise<void>;
};

export type TaskFlowPorts = TaskUseCasePorts & {
  /** Checks that an assignee is a member of the project; null where there are no members (the demo). */
  members: Pick<MemberRepository, "findProjectAccess"> | null;
  references: TaskReferences;
  followUps: TaskFollowUps;
};

/** A change to several tasks of a project. */
export type BulkTaskUpdatePorts<T> = {
  /**
   * Where the tasks are stored: the task flow's ports, the tasks read and written together, and how a changed task
   * is answered. Null where nothing is stored (the demo): each change is answered by `echo`.
   */
  store: { flow: TaskFlowPorts; tasks: BulkTaskRepository; present(task: Task): T } | null;
  echo(taskId: string, request: TaskUpdateRequest): Promise<T>;
};

export type CommentFlowPorts = TaskCollaborationUseCasePorts & {
  /** Where a new comment is announced (inboxes, the project's channels); null where nothing is (the demo). */
  notify: { inbox: InboxUseCasePorts; project: NotificationUseCasePorts } | null;
  log: { error(error: unknown): void };
};

/** What a webhook action posts: the rule, the task, and which run and action of the rule it is. */
export type AutomationWebhookBody = {
  rule: { id: string; name: string };
  task: Task;
  runId: string;
  actionIndex: number;
};

export type AutomationPorts = {
  automations: AutomationRunRepository;
  /** Actions change tasks through the same flow as people. */
  flow: TaskFlowPorts;
  notifications: NotificationUseCasePorts;
  /** A webhook action's call: the body carries the task as it is now (the caller sends it as its JSON). */
  webhooks: { post(url: string, body: AutomationWebhookBody, headers: Record<string, string>): Promise<void> };
};

export type TaskFollowUpPorts = {
  automation: AutomationPorts;
  notifications: NotificationUseCasePorts;
  /** `exists`: whether a notification with this id was made (the assignee is told once). */
  inbox: InboxUseCasePorts & { exists(id: string): Promise<boolean> };
  plugins: PluginUseCasePorts & { workspaceOfProject(projectId: string): Promise<string | null> };
};
