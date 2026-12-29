import type { Task, TaskStatusDefinition } from "../domain/task";
import type { TaskChangeCursor, TaskChangeState } from "../domain/task-changes";
import type { TaskEvent } from "../domain/task-history";
import type { TaskSearch } from "../domain/task-query";
import type { TaskTreeNode } from "../domain/task-tree";
import type { CalendarDate, Name, Position } from "../domain/values";
import type { Clock } from "./clock";

export type TaskCreateInput = {
  projectId: string;
  title?: string | null;
  description?: string | null;
  status?: string | null;
  priority?: unknown;
  assigneeUserId?: string | null;
  startsOn?: string | null;
  dueOn?: string | null;
  progress?: number | null;
  parentTaskId?: string | null;
  categoryId?: string | null;
  milestoneId?: string | null;
  tags?: unknown;
  source?: string | null;
  externalUrl?: string | null;
  githubIssueUrl?: string | null;
  backlogIssueUrl?: string | null;
};

export type TaskUpdateInput = {
  title?: string | null;
  description?: string | null;
  status?: string | null;
  priority?: unknown;
  assigneeUserId?: string | null;
  startsOn?: string | null;
  dueOn?: string | null;
  progress?: number | null;
  parentTaskId?: string | null;
  categoryId?: string | null;
  milestoneId?: string | null;
  tags?: unknown;
  /**
   * The version the change was made against (the edit form sends the one it opened). A task changed since is not
   * changed again: 409 task_version_conflict with the current task. Left out, a conflicting write is retried on the
   * latest task (other fields' changes are kept; for the same field the last write wins).
   */
  expectedVersion?: number | null;
};

/** The task fields an update writes (the use case's names: the repository maps them to its columns). */
export type TaskUpdatePatch = {
  title: string;
  description: string | null;
  status: Task["status"];
  priority: Task["priority"];
  assigneeUserId: string | null;
  startsOn: CalendarDate | null;
  dueOn: CalendarDate | null;
  progress: number;
  parentTaskId: string | null;
  categoryId: string | null;
  milestoneId: string | null;
  tags: string[];
  /** Set when the task enters a done status, cleared when it leaves one; undefined keeps it. */
  completedAt?: string | null;
};

/** Which tasks of several projects to list (see listWorkspaceTasksUseCase). */
export type TaskListFilter = {
  /** Only tasks assigned to this person; null: anyone's (assigned or not). */
  assigneeUserId: string | null;
  /** Only open tasks, as `isOpenTask` (domain/task) defines them: archived and done ones left out. */
  openOnly: boolean;
  /** At most this many (the caller asks for one more, to tell whether more exist). */
  limit: number;
};

/** A project's open tasks (`isOpenTask`), counted (the sidebar and the projects screen). */
export type ProjectTaskFigures = { projectId: string; open: number; overdue: number };

export type TaskRepository = {
  /**
   * The project's tasks in the board's order, at most `maxTasksPerProject`, without their descriptions (null, not
   * read at all, and no `descriptionExcerpt`): findById gives one task whole.
   */
  listByProjectId(projectId: string): Promise<Task[]>;
  /**
   * The project's task change counters (domain/task-changes), or null when there is no such project. Every write of
   * one of its tasks raises `changeSeq` and gives the task the raised value, in the write's transaction, so the
   * values commit in order. A write that takes a task out of the list (none does: tasks are never deleted one by
   * one nor moved to another project) would have to raise `resetSeq` to it, as a new project key does.
   */
  taskChangeState(projectId: string): Promise<TaskChangeState | null>;
  /**
   * The project's tasks written after `cursor` (their change counter above it), as listByProjectId gives them, in any
   * order, at most `limit`; read from an index on the counter, so only the changed tasks are read.
   */
  listChangedSince(projectId: string, cursor: TaskChangeCursor, limit: number): Promise<Task[]>;
  /**
   * The project's tasks that match, in the order of listByProjectId (the database does the filtering), at most
   * `search.limit`; like that list without their descriptions (null), but with the first
   * `taskDescriptionExcerptLength` characters of each in `descriptionExcerpt`.
   */
  search(projectId: string, search: TaskSearch): Promise<Task[]>;
  /** Tasks of these projects, soonest due first (no due date last), without their descriptions (null). */
  listByProjectIds(projectIds: string[], filter: TaskListFilter): Promise<Task[]>;
  /**
   * For each of these projects with open tasks (`isOpenTask`): how many, and how many were due before `today`
   * (YYYY-MM-DD).
   */
  figuresByProject(projectIds: string[], today: string): Promise<ProjectTaskFigures[]>;
  findById(id: string): Promise<Task | null>;
  /** The task of the organization with this key (PF-142), given as the project's key and the number. */
  findByKey(workspaceId: string, projectKey: string, number: number): Promise<Task | null>;
  /**
   * The organization's tasks with these keys (project key and number), as listByProjectId gives them (without their
   * descriptions), in any order; a key that names no task is left out. At most `maxTaskKeyLookup` keys.
   */
  findByKeys(workspaceId: string, keys: readonly { key: string; number: number }[]): Promise<Task[]>;
  /** How many tasks the project holds (for `maxTasksPerProject`). */
  count(projectId: string): Promise<number>;
  /**
   * Writes the task (with its `createdAt` / `updatedAt`, the use case's clock time) and its history events together (one transaction), numbered with the project's next number.
   * The write is refused atomically when the project already holds `maxTasksPerProject` tasks (`reason: "limit"`):
   * the use case checks before, and this guard holds when concurrent writes passed that check together.
   * With `guard.treeVersion` (a task made under a parent), written only if the project's tree is still at it
   * (`reason: "tree_moved"` otherwise). With `guard.recurrenceRun`, the recurrence run (still running) is marked
   * created with this task in the same transaction: both or neither (a run no longer running fails the write).
   */
  create(
    task: Task,
    events?: TaskEvent[],
    guard?: { treeVersion?: number; recurrenceRun?: { id: string; now: string } },
  ): Promise<TaskCreateResult>;
  /**
   * Writes the fields in the patch (and the events) only if the task is still at `guard.version`, and, with
   * `guard.treeVersion`, the project's task tree is still at it. False when either moved on: nothing is written.
   * `updatedAt` is the use case's clock time of the change.
   */
  update(
    id: string,
    patch: Partial<TaskUpdatePatch> & { updatedAt: string },
    events: TaskEvent[],
    guard: { version: number; treeVersion?: number },
  ): Promise<boolean>;
  /**
   * The project's tasks on the way up from each of `ancestorsOf` and on the way down from each of `descendantsOf`
   * (those tasks included), their ids and parents only: what checking a task's place in the tree reads, never the
   * whole project. A task of another project is neither returned nor followed. May return more.
   */
  treeAround(projectId: string, from: { ancestorsOf: string[]; descendantsOf: string[] }): Promise<TaskTreeNode[]>;
  /**
   * The project's tasks with these ids and those directly under `childrenOf`, as listByProjectId gives them (no
   * descriptions) and in its order: what a task's own page shows of the tasks around it, never the whole project. A
   * task of another project is not returned.
   */
  listAround(projectId: string, which: { ids: string[]; childrenOf: string }): Promise<Task[]>;
  /** The project's task tree version: raised by every write that gives a task a parent or another parent. */
  treeVersion(projectId: string): Promise<number>;
  listStatuses(projectId: string): Promise<TaskStatusDefinition[]>;
  /** Whether the category or milestone belongs to the project (ids from a request may name another project's). */
  taxonomyBelongsToProject(kind: "category" | "milestone", id: string, projectId: string): Promise<boolean>;
  /**
   * Stores the status unless the project already has `maxStatuses` (the use case's limit): false, storing nothing.
   * The count and the insert are one atomic step, so statuses made at once never pass the limit.
   */
  createStatus(status: TaskStatusDefinition, maxStatuses: number): Promise<boolean>;
  updateStatus(projectId: string, statusId: string, patch: TaskStatusUpdatePatch): Promise<void>;
};

/** One task's change in a write of several: the fields that change, their events, and the version it was read at. */
export type TaskBatchWrite = {
  id: string;
  patch: Partial<TaskUpdatePatch> & { updatedAt: string };
  events: TaskEvent[];
  version: number;
};

/** Several tasks of one project, read and written at once (a bulk change). */
export type BulkTaskRepository = {
  /** The tasks with these ids that exist, whole (as findById gives each), in any order. */
  findByIds(ids: string[]): Promise<Task[]>;
  /**
   * Writes every change with its events and its follow-up record, all or nothing (one batch / transaction), only if
   * every task is still at its `version` and, with `guard.treeVersion`, the project's task tree is still at it (it
   * is raised once). False when any of them moved on: nothing is written.
   */
  updateMany(writes: TaskBatchWrite[], guard: { projectId: string; treeVersion?: number }): Promise<boolean>;
};

/** What a task write did: written, or not, and why (nothing is written then). */
export type TaskCreateResult = { ok: true } | { ok: false; reason: "limit" | "tree_moved" };

/** The status fields an update writes (the use case's names: the repository maps them to its columns). */
export type TaskStatusUpdatePatch = {
  name: Name;
  color: string;
  position: Position;
  isDone: boolean;
  isArchived: boolean;
  isReview: boolean;
  /** The use case's clock time of the change. */
  updatedAt: string;
};

export type TaskUseCasePorts = {
  ids: {
    create(): string;
  };
  clock: Clock;
  tasks: TaskRepository;
};
