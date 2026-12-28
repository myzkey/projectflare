import { ApplicationError } from "../../domain/errors";
import { checkTaskValues, maxTasksPerProject, taskLimitReached } from "../../domain/task-input";
import {
  maxPosition,
  type Name,
  parseBoolean,
  parseDateRange,
  parseName,
  parsePosition,
  type Position,
  storedValue,
} from "../../domain/values";
import { parseTaskKey } from "../../domain/project";
import {
  changesCanFollow,
  cursorOfFullRead,
  encodeTaskChangeCursor,
  maxTaskChangesPerRead,
  parseTaskChangeCursor,
  type TaskChangeCursor,
} from "../../domain/task-changes";
import {
  compareTasksInBoardOrder,
  encodeCursor,
  type SearchPage,
  searchLimit,
  searchText,
  textQueryOf,
  taskCursorKey,
  taskSortDefaults,
} from "../../domain/task-query";
import {
  type ChangeContext,
  defaultChangeContext,
  type TaskEvent,
  taskChanges,
  taskEventsFor,
} from "../../domain/task-history";
import {
  createTask,
  defaultTaskStatuses,
  normalizePriority,
  normalizeTags,
  type Task,
  type TaskStatus,
  type TaskStatusDefinition,
} from "../../domain/task";
import type {
  BulkTaskRepository,
  ProjectTaskFigures,
  TaskCreateInput,
  TaskTreeNode,
  TaskUpdateInput,
  TaskUpdatePatch,
  TaskUseCasePorts,
} from "../../ports/tasks";
import type { TaskCollaborationRepository } from "../../ports/task-collaboration";
import type { Actor } from "./access-policy";

const MAX_TASK_DEPTH = 3;

/**
 * The project's tasks in the board's order, at most `maxTasksPerProject`, without their descriptions (null, not even
 * their start: the list is read whole, so every column counts): getTaskUseCase gives one task whole. With them the
 * cursor its changes can be read from (listProjectTaskChangesUseCase), or null when they cannot (cursorOfFullRead).
 */
export async function listProjectTasksUseCase(
  projectId: string,
  ports: TaskUseCasePorts,
): Promise<{ tasks: Task[]; cursor: string | null }> {
  // The counter before the list: a change the list misses was numbered after it, so the next changes bring it.
  const state = await ports.tasks.taskChangeState(projectId);
  const tasks = await ports.tasks.listByProjectId(projectId);
  const cursor = cursorOfFullRead(state);
  return { tasks, cursor: cursor === null ? null : encodeTaskChangeCursor(cursor) };
}

/**
 * What changed in the project's task list since `changedSince` (a cursor a read gave): the tasks written since,
 * as the list gives them (made, changed, moved to another status, archived, done), in the board's order, and the
 * cursor to read the next changes from. `reset` when the changes cannot stand for a full read (changesCanFollow,
 * or more than `maxTaskChangesPerRead` of them): the client reads the list whole.
 */
export async function listProjectTaskChangesUseCase(
  projectId: string,
  changedSince: unknown,
  ports: TaskUseCasePorts,
): Promise<{ reset: true } | { reset: false; cursor: string; tasks: Task[] }> {
  const since = parseTaskChangeCursor(changedSince);
  // Read before the tasks, as for the whole list: a write after it is above the next cursor.
  const state = await ports.tasks.taskChangeState(projectId);
  if (!state) throw new ApplicationError("project_not_found", 404);
  if (!changesCanFollow(state, since)) return { reset: true };
  const tasks = await ports.tasks.listChangedSince(projectId, since, maxTaskChangesPerRead + 1);
  if (tasks.length > maxTaskChangesPerRead) return { reset: true };
  return {
    reset: false,
    cursor: encodeTaskChangeCursor(state.changeSeq as TaskChangeCursor),
    tasks: tasks.sort(compareTasksInBoardOrder),
  };
}

/** One task, with its whole description. */
export async function getTaskUseCase(taskId: string, ports: TaskUseCasePorts): Promise<Task> {
  const task = await ports.tasks.findById(taskId);
  if (!task) throw new ApplicationError("task_not_found", 404);
  return task;
}

/**
 * The tasks around a task, as its own page shows them: the tasks it is inside (outermost first), its subtasks (in the
 * list's order) and the tasks of its dependencies, those it waits for and those waiting for it. Read without the
 * project's list (up to 10,000 tasks): the page of a task opened by its link needs only these.
 */
export type TaskRelatives = { ancestors: Task[]; children: Task[]; waitsFor: Task[]; blocks: Task[] };

export type TaskRelativesPorts = {
  tasks: Pick<TaskUseCasePorts["tasks"], "findById" | "treeAround" | "listAround">;
  dependencies: Pick<TaskCollaborationRepository, "listDependenciesAround">;
};

export async function getTaskRelativesUseCase(taskId: string, ports: TaskRelativesPorts): Promise<TaskRelatives> {
  const task = await ports.tasks.findById(taskId);
  if (!task) throw new ApplicationError("task_not_found", 404);
  const [tree, dependencies] = await Promise.all([
    task.parentTaskId
      ? ports.tasks.treeAround(task.projectId, { ancestorsOf: [task.parentTaskId], descendantsOf: [] })
      : Promise.resolve([]),
    ports.dependencies.listDependenciesAround(task.id),
  ]);
  const ancestorIds = ancestorIdsOf(task, tree);
  const waitsForIds = dependencies.filter((link) => link.taskId === task.id).map((link) => link.dependsOnTaskId);
  const blocksIds = dependencies.filter((link) => link.dependsOnTaskId === task.id).map((link) => link.taskId);
  const around = await ports.tasks.listAround(task.projectId, {
    ids: [...new Set([...ancestorIds, ...waitsForIds, ...blocksIds])],
    childrenOf: task.id,
  });
  const byId = new Map(around.map((found) => [found.id, found]));
  const pick = (ids: string[]) => ids.flatMap((id) => byId.get(id) ?? []);
  return {
    ancestors: pick(ancestorIds),
    children: around.filter((found) => found.parentTaskId === task.id && found.id !== task.id),
    waitsFor: pick(waitsForIds),
    blocks: pick(blocksIds),
  };
}

/**
 * The ids of the tasks a task is inside, outermost first, from its part of the tree: at most `MAX_TASK_DEPTH` of
 * them, stopping at a task met before (a loop in the stored tree) or one the part does not hold.
 */
function ancestorIdsOf(task: Pick<Task, "id" | "parentTaskId">, tree: readonly TaskTreeNode[]): string[] {
  const parents = new Map(tree.map((node) => [node.id, node.parentTaskId]));
  const chain: string[] = [];
  const seen = new Set([task.id]);
  for (let id = task.parentTaskId; id && !seen.has(id) && chain.length < MAX_TASK_DEPTH; id = parents.get(id) ?? null) {
    if (!parents.has(id)) break;
    seen.add(id);
    chain.unshift(id);
  }
  return chain;
}

/**
 * The project's tasks that match all the given filters (text in the title or description, status, assignee, due on
 * or before a day), a page of results at a time (at most `searchLimits.max`) in the board's order. The database does
 * the filtering. Like the project's list, without descriptions (null), but the start of each in `descriptionExcerpt`:
 * getTaskUseCase (MCP `tasks.get`) gives one task whole.
 */
export async function searchProjectTasksUseCase(
  projectId: string,
  input: {
    query?: unknown;
    status?: unknown;
    assigneeUserId?: unknown;
    dueBefore?: unknown;
    limit?: unknown;
    cursor?: unknown;
  },
  ports: TaskUseCasePorts,
): Promise<SearchPage<Task>> {
  const limit = searchLimit(input.limit);
  const found = await ports.tasks.search(projectId, {
    query: textQueryOf(input.query),
    status: searchText(input.status),
    assigneeUserId: searchText(input.assigneeUserId),
    dueBefore: searchText(input.dueBefore),
    limit: limit + 1,
    after: taskCursorKey(input.cursor),
  });
  const items = found.slice(0, limit);
  const last = items.at(-1);
  const hasMore = found.length > limit && last !== undefined;
  return {
    items,
    hasMore,
    nextCursor: hasMore
      ? encodeCursor({
          statusPosition: last.statusPosition ?? taskSortDefaults.statusPosition,
          dueOn: last.dueOn ?? taskSortDefaults.dueOn,
          createdAt: last.createdAt,
          id: last.id,
        })
      : null,
  };
}

const defaultWorkspaceTaskLimit = 300;
const maxWorkspaceTaskLimit = 1000;

/**
 * Tasks across the projects a person can see (the caller passes those), for "my tasks" and other cross-project
 * views: one person's or anyone's, open or all. `truncated` says there were more than `limit`.
 */
export async function listWorkspaceTasksUseCase(
  input: { projectIds: string[]; assigneeUserId: string | null; openOnly: boolean; limit?: unknown },
  ports: TaskUseCasePorts,
): Promise<{ tasks: Task[]; truncated: boolean }> {
  const limit = Math.min(
    Math.max(Math.trunc(Number(input.limit) || defaultWorkspaceTaskLimit), 1),
    maxWorkspaceTaskLimit,
  );
  if (!input.projectIds.length) return { tasks: [], truncated: false };
  const tasks = await ports.tasks.listByProjectIds(input.projectIds, {
    assigneeUserId: input.assigneeUserId,
    openOnly: input.openOnly,
    limit: limit + 1,
  });
  return { tasks: tasks.slice(0, limit), truncated: tasks.length > limit };
}

/**
 * How many open tasks each project has, and how many of them are overdue, counted in the database: the sidebar shows
 * these on every page. `today` is the reader's date (YYYY-MM-DD), as due dates are days without a time zone.
 */
export async function projectTaskFiguresUseCase(
  input: { projectIds: string[]; today: unknown },
  ports: TaskUseCasePorts,
): Promise<ProjectTaskFigures[]> {
  const today =
    typeof input.today === "string" && /^\d{4}-\d{2}-\d{2}$/.test(input.today)
      ? input.today
      : ports.clock.now().slice(0, 10);
  if (!input.projectIds.length) return [];
  return ports.tasks.figuresByProject(input.projectIds, today);
}

/** The organization's task with this key (PF-142, case ignored); the caller checks the person may see its project. */
/** A task by its key (PF-142); someone outside the task's project does not learn that it exists. */
export async function findTaskByKeyUseCase(
  input: { workspaceId: string; key: string },
  actor: Actor<"projectRole">,
  ports: TaskUseCasePorts,
): Promise<Task> {
  const parsed = parseTaskKey(input.key);
  const task = parsed && (await ports.tasks.findByKey(input.workspaceId, parsed.key, parsed.number));
  if (!task || !(await actor.projectRole(task.projectId))) throw new ApplicationError("task_not_found", 404);
  return task;
}

export async function listTaskStatusesUseCase(
  projectId: string,
  ports: TaskUseCasePorts,
): Promise<TaskStatusDefinition[]> {
  const statuses = await ports.tasks.listStatuses(projectId);
  return statuses.length ? statuses : startingStatuses(projectId, ports.clock.now());
}

/**
 * A project's statuses have names of their own (the database keeps them unique): another status by the same name,
 * whatever its case, is refused with an error the screen can explain, rather than failing as it is written.
 */
function checkStatusName(statuses: TaskStatusDefinition[], name: string, statusId: string | null) {
  const taken = statuses.some(
    (status) => status.id !== statusId && status.name.trim().toLowerCase() === name.trim().toLowerCase(),
  );
  if (taken) throw new ApplicationError("task_status_name_taken", 409);
}

/** The most statuses a project has (its board's columns). */
export const maxTaskStatusesPerProject = 50;

const taskStatusLimitReached = () =>
  new ApplicationError("task_status_limit_reached", 409, {
    limit: "taskStatusesPerProject",
    max: maxTaskStatusesPerProject,
  });
/** The longest status name, in characters. */
export const taskStatusNameMaxLength = 60;

const statusName = (value: unknown) => parseName(value, { field: "name", max: taskStatusNameMaxLength });
/** A flag sent as true or false; left out (or null) keeps `fallback`. */
const statusFlag = (value: unknown, field: string, fallback: boolean): boolean =>
  value === undefined || value === null ? fallback : parseBoolean(value, { field });

export async function createTaskStatusUseCase(
  input: {
    projectId: string;
    name?: unknown;
    color?: string | null;
    isDone?: unknown;
    isArchived?: unknown;
  },
  ports: TaskUseCasePorts,
): Promise<TaskStatusDefinition> {
  const name =
    input.name === undefined || input.name === null || (typeof input.name === "string" && !input.name.trim())
      ? ("New status" as Name)
      : statusName(input.name);
  const isDone = statusFlag(input.isDone, "isDone", false);
  const isArchived = statusFlag(input.isArchived, "isArchived", false);
  const statuses = await listTaskStatusesUseCase(input.projectId, ports);
  if (statuses.length >= maxTaskStatusesPerProject) throw taskStatusLimitReached();
  const now = ports.clock.now();
  const status: TaskStatusDefinition = {
    id: ports.ids.create(),
    projectId: input.projectId,
    name,
    color: normalizeColor(input.color),
    position: Math.min(statuses.length ? Math.max(...statuses.map((item) => item.position)) + 1 : 1, maxPosition),
    isDone,
    isArchived,
    createdAt: now,
    updatedAt: now,
  };

  checkStatusName(statuses, status.name, null);
  // Statuses made at once can fill the project since it was counted above: the write counts again, atomically.
  if (!(await ports.tasks.createStatus(status, maxTaskStatusesPerProject))) throw taskStatusLimitReached();
  return status;
}

export async function updateTaskStatusUseCase(
  input: {
    projectId: string;
    statusId: string;
    name?: unknown;
    color?: string | null;
    position?: unknown;
    isDone?: unknown;
    isArchived?: unknown;
  },
  ports: TaskUseCasePorts,
): Promise<TaskStatusDefinition> {
  // What was sent is checked before anything is read: a wrong type is 400 with its field.
  const sentName =
    input.name === undefined || input.name === null || (typeof input.name === "string" && !input.name.trim())
      ? null
      : statusName(input.name);
  const sentPosition =
    input.position === undefined || input.position === null
      ? null
      : parsePosition(input.position, { field: "position" });
  const statuses = await listTaskStatusesUseCase(input.projectId, ports);
  const existing = statuses.find((status) => status.id === input.statusId);
  if (!existing) throw new ApplicationError("task_status_not_found", 404);
  const name = sentName ?? storedValue<Name>(existing.name);
  checkStatusName(statuses, name, existing.id);

  await ports.tasks.updateStatus(input.projectId, input.statusId, {
    name,
    color: normalizeColor(input.color ?? existing.color),
    position: sentPosition ?? storedValue<Position>(Math.max(1, Math.round(existing.position))),
    isDone: statusFlag(input.isDone, "isDone", existing.isDone),
    isArchived: statusFlag(input.isArchived, "isArchived", existing.isArchived),
    updatedAt: ports.clock.now(),
  });

  const updated = (await listTaskStatusesUseCase(input.projectId, ports)).find(
    (status) => status.id === input.statusId,
  );
  if (!updated) throw new ApplicationError("task_status_not_found", 404);
  return updated;
}

export async function createProjectTaskUseCase(
  input: TaskCreateInput,
  ports: TaskUseCasePorts,
  context?: ChangeContext,
): Promise<Task> {
  return (await createTaskWithHistoryUseCase(input, ports, context)).task;
}

/**
 * A category or milestone a request names instead of giving its id (task-flow.ts): found or made only once every
 * check of the task has passed, just before it is written, so a refused task leaves nothing behind. Each is asked
 * at most once and gives the id (null: none).
 */
export type NamedTaskReferences = {
  categoryId?: (projectId: string) => Promise<string | null>;
  milestoneId?: (projectId: string) => Promise<string | null>;
};

/** The references, each looked up at most once however many times a write is tried. */
function lookedUpOnce(named: NamedTaskReferences | undefined) {
  const memo = (lookup?: (projectId: string) => Promise<string | null>) => {
    let id: Promise<string | null> | undefined;
    return lookup && ((projectId: string) => (id ??= lookup(projectId)));
  };
  return { categoryId: memo(named?.categoryId), milestoneId: memo(named?.milestoneId) };
}

/** Creates a task and records a "created" event; returns both (automations start from the events). */
export async function createTaskWithHistoryUseCase(
  sent: TaskCreateInput,
  ports: TaskUseCasePorts,
  context: ChangeContext = defaultChangeContext(null, ports.ids.create()),
  write: {
    /** A recurrence run marked created with the task, in the same write. */
    recurrenceRun?: { id: string; now: string };
    named?: NamedTaskReferences;
  } = {},
): Promise<{ task: Task; events: TaskEvent[] }> {
  // The same checks for every way in (REST, MCP, webhooks): 400 with the field, never a 500 or a silent default.
  const input = checkTaskValues(sent);
  const statuses = await listTaskStatusesUseCase(input.projectId, ports);
  const parentTaskId = normalizeParentTaskId(input.parentTaskId);

  const categoryId = await ownedTaxonomyId("category", input.categoryId, input.projectId, ports);
  const milestoneId = await ownedTaxonomyId("milestone", input.milestoneId, input.projectId, ports);

  const task = createTask({
    id: ports.ids.create(),
    projectId: input.projectId,
    title: input.title,
    description: input.description,
    status: normalizeStatus(input.status, statuses),
    priority: input.priority,
    assigneeUserId: input.assigneeUserId,
    startsOn: input.startsOn,
    dueOn: input.dueOn,
    progress: input.progress,
    parentTaskId,
    categoryId,
    milestoneId,
    tags: input.tags,
    source: input.source,
    externalUrl: input.externalUrl,
    githubIssueUrl: input.githubIssueUrl,
    backlogIssueUrl: input.backlogIssueUrl,
    now: ports.clock.now(),
  });
  const done = statuses.find((status) => status.id === task.status)?.isDone;
  if (done) task.completedAt = task.createdAt;

  const events = taskEventsFor(
    task,
    [{ field: "created", oldValue: null, newValue: { title: task.title, status: task.status } }],
    context,
    ports.clock.now(),
    () => ports.ids.create(),
  );
  const named = lookedUpOnce(write.named);
  for (let attempt = 1; ; attempt++) {
    // Under a parent, the tree is checked as of a version, and the task is written only if it is still that one.
    const treeVersion = parentTaskId ? await ports.tasks.treeVersion(input.projectId) : undefined;
    if (parentTaskId) {
      // The parent and the tasks above it: all a new task's place depends on.
      const projectTasks = await ports.tasks.treeAround(input.projectId, {
        ancestorsOf: [parentTaskId],
        descendantsOf: [],
      });
      validateTaskParent({ taskId: null, projectId: input.projectId, parentTaskId, projectTasks });
    }
    // A project that holds `maxTasksPerProject` tasks takes no more (the write checks again, atomically).
    if ((await ports.tasks.count(input.projectId)) >= maxTasksPerProject) throw taskLimitReached();
    // Every check has passed: now a category or milestone given by name is found or made.
    if (named.categoryId) task.categoryId = await named.categoryId(input.projectId);
    if (named.milestoneId) task.milestoneId = await named.milestoneId(input.projectId);
    const written = await ports.tasks.create(task, events, { treeVersion, recurrenceRun: write.recurrenceRun });
    if (written.ok) break;
    if (written.reason === "limit") throw taskLimitReached();
    if (attempt >= maxWriteAttempts) throw new ApplicationError("task_version_conflict", 409);
  }
  // Read back: the repository numbered it (number, taskKey).
  return { task: (await ports.tasks.findById(task.id)) ?? task, events };
}

export async function updateTaskUseCase(
  taskId: string,
  input: TaskUpdateInput,
  ports: TaskUseCasePorts,
  context?: ChangeContext,
): Promise<Task> {
  return (await updateTaskWithHistoryUseCase(taskId, input, ports, context)).task;
}

/** Updates a task and records one event per field that really changed; returns both. */
export async function updateTaskWithHistoryUseCase(
  taskId: string,
  sent: TaskUpdateInput,
  ports: TaskUseCasePorts,
  context: ChangeContext = defaultChangeContext(null, ports.ids.create()),
  /** A category or milestone set by name; it replaces one given by id. */
  namedReferences?: NamedTaskReferences,
): Promise<{ task: Task; events: TaskEvent[] }> {
  const input = checkTaskValues(sent);
  const expectedVersion = input.expectedVersion ?? null;
  const named = lookedUpOnce(namedReferences);
  for (let attempt = 1; ; attempt++) {
    const existing = await ports.tasks.findById(taskId);
    if (!existing) throw new ApplicationError("task_not_found", 404);
    if (expectedVersion !== null && versionOf(existing) !== expectedVersion) throw versionConflict(existing);
    const result = await tryUpdateTask(existing, input, ports, context, named);
    if (result) return result;
    // Someone wrote in between. With the version the caller saw, a change to the task itself is theirs to look at.
    const latest = await ports.tasks.findById(taskId);
    if (!latest) throw new ApplicationError("task_not_found", 404);
    if (expectedVersion !== null && versionOf(latest) !== expectedVersion) throw versionConflict(latest);
    if (attempt >= maxWriteAttempts) throw versionConflict(latest);
  }
}

/** A task change once checkTaskValues has passed it (its dates are CalendarDates). */
type CheckedTaskUpdate = ReturnType<typeof checkTaskValues<TaskUpdateInput>>;

/** Tries a write; how many times before giving up on a task that keeps changing. */
const maxWriteAttempts = 3;

const versionOf = (task: Task) => Number(task.version ?? 1);

function versionConflict(current: Task) {
  return new ApplicationError("task_version_conflict", 409, { currentVersion: versionOf(current), task: current });
}

/**
 * The update applied to `existing` as read: only the fields that really change are written, and one event each,
 * if the task (and, for a new parent, the project's task tree) is still as read. Null when it was not.
 */
async function tryUpdateTask(
  existing: Task,
  input: CheckedTaskUpdate,
  ports: TaskUseCasePorts,
  context: ChangeContext,
  named: ReturnType<typeof lookedUpOnce>,
): Promise<{ task: Task; events: TaskEvent[] } | null> {
  const taskId = existing.id;
  const statuses = await listTaskStatusesUseCase(existing.projectId, ports);
  const hasParentUpdate = Object.hasOwn(input, "parentTaskId");
  // Read before the tasks it checks: the write applies only if no other tree change came in between.
  const treeVersion = parentChangeOf(existing, input) ? await ports.tasks.treeVersion(existing.projectId) : undefined;
  const projectTasks = hasParentUpdate ? await treeOf(existing.projectId, [existing.id], input, ports) : null;
  const plan = await planTaskUpdate(existing, input, ports, context, {
    statuses,
    projectTasks,
    ownedId: (kind, value) => ownedTaxonomyId(kind, value, existing.projectId, ports),
    named,
  });
  // Nothing changes: nothing is written (no new version, no event).
  if (!plan) return { task: existing, events: [] };
  const written = await ports.tasks.update(taskId, plan.patch, plan.events, {
    version: versionOf(existing),
    treeVersion,
  });
  if (!written) return null;

  const updated = await ports.tasks.findById(taskId);
  if (!updated) throw new ApplicationError("task_not_found", 404);
  return { task: updated, events: plan.events };
}

/**
 * What checking an update's parent for these tasks reads: the parent it gives and the tasks above it (its depth, and
 * a cycle), and each task with the tasks below it (how deep the moved subtree goes). In a bulk move, the moves
 * before a task change nothing else its checks read: each goes under that parent, which lands it below another moved
 * task only when that parent is below it too, a cycle the checks refuse first.
 */
function treeOf(projectId: string, taskIds: string[], input: CheckedTaskUpdate, ports: TaskUseCasePorts) {
  const parentTaskId = normalizeParentTaskId(input.parentTaskId);
  return ports.tasks.treeAround(projectId, {
    ancestorsOf: parentTaskId ? [parentTaskId] : [],
    descendantsOf: taskIds,
  });
}

/** The new parent an update gives the task, when it gives it another one than it has. */
function parentChangeOf(existing: Task, input: CheckedTaskUpdate) {
  return Object.hasOwn(input, "parentTaskId") && normalizeParentTaskId(input.parentTaskId) !== existing.parentTaskId;
}

/** What checking an update needs besides the task: read once for one task, or once for all of a bulk change. */
type TaskUpdateLookups = {
  statuses: TaskStatusDefinition[];
  /** The part of the project's tree the update's parent is checked against (`treeOf`), when it sets one. */
  projectTasks: TaskTreeNode[] | null;
  /** A category or milestone id from the update, once checked to be the project's (404 otherwise). */
  ownedId(kind: "category" | "milestone", value: string | null | undefined): Promise<string | null>;
  named: ReturnType<typeof lookedUpOnce>;
};

/**
 * Every rule of a task update, applied to `existing` as read: the fields that really change (the patch to write,
 * with `updatedAt`) and one event each. Null when nothing changes. Throws the update's 400 / 404 when a check fails.
 */
async function planTaskUpdate(
  existing: Task,
  input: CheckedTaskUpdate,
  ports: TaskUseCasePorts,
  context: ChangeContext,
  lookups: TaskUpdateLookups,
): Promise<{
  patch: Partial<TaskUpdatePatch> & { updatedAt: string };
  events: TaskEvent[];
  next: TaskUpdatePatch;
} | null> {
  const { statuses, named } = lookups;
  const hasParentUpdate = Object.hasOwn(input, "parentTaskId");
  const hasAssigneeUpdate = Object.hasOwn(input, "assigneeUserId");
  const parentTaskId = hasParentUpdate ? normalizeParentTaskId(input.parentTaskId) : existing.parentTaskId;
  const hasCategoryUpdate = Object.hasOwn(input, "categoryId");
  const hasMilestoneUpdate = Object.hasOwn(input, "milestoneId");
  const hasTagsUpdate = Object.hasOwn(input, "tags");
  if (hasParentUpdate) {
    validateTaskParent({
      taskId: existing.id,
      projectId: existing.projectId,
      parentTaskId,
      projectTasks: lookups.projectTasks ?? [],
    });
  }

  // An update without a status keeps the task's status (normalizeStatus would pick the first status).
  const status = input.status ? (normalizeStatus(input.status, statuses) ?? existing.status) : existing.status;
  // Moving a task into a done status completes it (progress 100), and moving it out of one reopens it (progress
  // back to 0 if it was 100), unless the update sets the progress itself.
  const isDoneStatus = (id: string) => Boolean(statuses.find((candidate) => candidate.id === id)?.isDone);
  const becameDone = status !== existing.status && isDoneStatus(status);
  const reopened = status !== existing.status && isDoneStatus(existing.status) && !isDoneStatus(status);
  const progress = input.progress ?? (becameDone ? 100 : reopened && existing.progress === 100 ? 0 : existing.progress);

  const next: TaskUpdatePatch = {
    title: input.title?.trim() || existing.title,
    description: input.description ?? existing.description,
    status,
    priority: input.priority ? normalizePriority(input.priority) : existing.priority,
    assigneeUserId: hasAssigneeUpdate ? normalizeOptionalId(input.assigneeUserId) : existing.assigneeUserId,
    // undefined keeps a date; null or "" clears it.
    startsOn: input.startsOn === undefined ? existing.startsOn : input.startsOn || null,
    dueOn: input.dueOn === undefined ? existing.dueOn : input.dueOn || null,
    progress: clampProgress(progress),
    parentTaskId,
    categoryId: hasCategoryUpdate ? await lookups.ownedId("category", input.categoryId) : existing.categoryId,
    milestoneId: hasMilestoneUpdate ? await lookups.ownedId("milestone", input.milestoneId) : existing.milestoneId,
    tags: hasTagsUpdate ? normalizeTags(input.tags) : existing.tags,
  };
  // A date this update moves must keep the start on or before the due date, the other one as the task has it.
  if (input.startsOn !== undefined || input.dueOn !== undefined) {
    parseDateRange(next.startsOn, next.dueOn);
  }
  // Every check has passed: now a category or milestone given by name is found or made.
  if (named.categoryId) next.categoryId = await named.categoryId(existing.projectId);
  if (named.milestoneId) next.milestoneId = await named.milestoneId(existing.projectId);
  const changes = taskChanges(existing, next);
  if (!changes.length) return null;
  // Only what changes: a field this update does not touch keeps whatever another write gave it.
  const patch: Partial<TaskUpdatePatch> = Object.fromEntries(changes.map((change) => [change.key, next[change.key]]));
  const now = ports.clock.now();
  if (status !== existing.status) {
    if (isDoneStatus(status)) patch.completedAt = now;
    else if (isDoneStatus(existing.status)) patch.completedAt = null;
  }
  const events = taskEventsFor(existing, changes, context, now, () => ports.ids.create());
  return { patch: { ...patch, updatedAt: now }, events, next };
}

/**
 * One update applied to several tasks of a project (a bulk change; `tasks` as read, in order, each the project's),
 * with every rule of a task update for each, as if they were changed one after another in that order. Their
 * statuses, the category and milestone given and the project's tree are read once; the changes, their events and
 * their follow-up records are written together, all or nothing. A task that another write changed in between makes
 * the whole change start again on the latest tasks (as one task's update does); after `maxWriteAttempts` it is
 * 409 task_version_conflict with that task, nothing written. A category or milestone given by name is found or
 * made once, only when every task has passed its checks. Returns the tasks as they are now, in order, and the
 * events of each task that changed.
 */
export async function updateTasksWithHistoryUseCase(
  projectId: string,
  tasks: Task[],
  sent: TaskUpdateInput,
  ports: TaskUseCasePorts & { bulk: BulkTaskRepository },
  context: ChangeContext,
  namedReferences?: NamedTaskReferences,
): Promise<{ tasks: Task[]; events: TaskEvent[][] }> {
  const input = checkTaskValues(sent);
  const taskIds = tasks.map((task) => task.id);
  const statuses = await listTaskStatusesUseCase(projectId, ports);
  // The update is the same for every task: an id it gives is checked once.
  const owned = new Map<string, Promise<string | null>>();
  const ownedId = (kind: "category" | "milestone", value: string | null | undefined) => {
    if (!owned.has(kind)) owned.set(kind, ownedTaxonomyId(kind, value, projectId, ports));
    return owned.get(kind) as Promise<string | null>;
  };
  const named = lookedUpOnce(namedReferences);
  const byName = Boolean(named.categoryId || named.milestoneId);
  let current = tasks;
  for (let attempt = 1; ; attempt++) {
    const parentChanges = current.some((task) => parentChangeOf(task, input));
    const treeVersion = parentChanges ? await ports.tasks.treeVersion(projectId) : undefined;
    const projectTasks = Object.hasOwn(input, "parentTaskId")
      ? await treeOf(
          projectId,
          current.map((task) => task.id),
          input,
          ports,
        )
      : null;
    /** Each task checked in turn against the tree as the ones before it leave it. */
    const plan = async (lookupsNamed: ReturnType<typeof lookedUpOnce>) => {
      let tree = projectTasks;
      const plans = [];
      for (const task of current) {
        const planned = await planTaskUpdate(task, input, ports, context, {
          statuses,
          projectTasks: tree,
          ownedId,
          named: lookupsNamed,
        });
        if (planned && tree && planned.next.parentTaskId !== task.parentTaskId) {
          tree = tree.map((item) =>
            item.id === task.id ? { ...item, parentTaskId: planned.next.parentTaskId } : item,
          );
        }
        plans.push(planned);
      }
      return plans;
    };
    // By name: every task is checked first, so a refused one leaves no new category or milestone behind.
    if (byName) await plan({ categoryId: undefined, milestoneId: undefined });
    const plans = await plan(named);
    const writes = plans.flatMap((planned, index) =>
      planned
        ? [{ id: current[index].id, patch: planned.patch, events: planned.events, version: versionOf(current[index]) }]
        : [],
    );
    if (!writes.length) return { tasks: current, events: [] };
    if (await ports.bulk.updateMany(writes, { projectId, treeVersion })) {
      const updated = new Map((await ports.bulk.findByIds(taskIds)).map((task) => [task.id, task]));
      return {
        tasks: current.map((task) => updated.get(task.id) ?? task),
        events: writes.map((write) => write.events),
      };
    }
    // Someone wrote in between: the latest tasks, still the project's.
    const latest = await projectTasksByIds(projectId, taskIds, ports.bulk);
    if (attempt >= maxWriteAttempts) {
      const moved = latest.find((task, index) => versionOf(task) !== versionOf(current[index])) ?? latest[0];
      throw versionConflict(moved);
    }
    current = latest;
  }
}

/** The tasks with these ids, in that order: 404 task_not_found when one is missing or not the project's. */
export async function projectTasksByIds(projectId: string, taskIds: string[], tasks: BulkTaskRepository) {
  const found = new Map((await tasks.findByIds(taskIds)).map((task) => [task.id, task]));
  return taskIds.map((id) => {
    const task = found.get(id);
    if (!task || task.projectId !== projectId) throw new ApplicationError("task_not_found", 404);
    return task;
  });
}

/** A status of the project, by id; none given picks the first. A status the project does not have is refused. */
function normalizeStatus(value: string | null | undefined, statuses: TaskStatusDefinition[]): TaskStatus | undefined {
  if (!value) return statuses[0]?.id;
  if (statuses.some((status) => status.id === value)) return value;
  throw new ApplicationError("task_status_not_found", 400);
}

/** A project without statuses of its own (none stored) shows the ones every new project starts with. */
function startingStatuses(projectId: string, now: string): TaskStatusDefinition[] {
  return defaultTaskStatuses().map((status) => ({
    ...status,
    projectId,
    createdAt: now,
    updatedAt: now,
  }));
}

function normalizeColor(value: string | null | undefined) {
  return /^#[0-9a-f]{6}$/i.test(value ?? "") ? String(value) : "#64748b";
}

function clampProgress(value: number): number {
  return Math.min(100, Math.max(0, Math.round(value)));
}

function normalizeParentTaskId(value: string | null | undefined): string | null {
  return value?.trim() || null;
}

function normalizeOptionalId(value: string | null | undefined): string | null {
  return value?.trim() || null;
}

/** The id, once checked to belong to the project: a task never points at another project's category or milestone. */
async function ownedTaxonomyId(
  kind: "category" | "milestone",
  value: string | null | undefined,
  projectId: string,
  ports: TaskUseCasePorts,
): Promise<string | null> {
  const id = normalizeOptionalId(value);
  if (id && !(await ports.tasks.taxonomyBelongsToProject(kind, id, projectId))) {
    throw new ApplicationError(`task_${kind}_not_found`, 404);
  }
  return id;
}

function validateTaskParent(input: {
  taskId: string | null;
  projectId: string;
  parentTaskId: string | null;
  projectTasks: TaskTreeNode[];
}) {
  if (!input.parentTaskId) {
    ensureDescendantsFitDepth(input.taskId, null, input.projectTasks);
    return;
  }

  if (input.taskId === input.parentTaskId) throw new ApplicationError("task_cannot_parent_itself", 400);

  const parent = input.projectTasks.find((task) => task.id === input.parentTaskId);
  if (!parent) throw new ApplicationError("parent_task_not_found", 404);
  if (parent.projectId !== input.projectId) throw new ApplicationError("parent_task_project_mismatch", 400);

  if (input.taskId && isDescendant(input.parentTaskId, input.taskId, input.projectTasks)) {
    throw new ApplicationError("task_parent_cycle", 400);
  }

  ensureDescendantsFitDepth(input.taskId, input.parentTaskId, input.projectTasks);
}

function ensureDescendantsFitDepth(taskId: string | null, parentTaskId: string | null, tasks: TaskTreeNode[]) {
  const parentDepth = parentTaskId ? depthOf(parentTaskId, tasks) : 0;
  if (parentDepth >= MAX_TASK_DEPTH) throw new ApplicationError("task_nesting_limit_exceeded", 400);

  if (!taskId) return;

  const descendants = descendantTasks(taskId, tasks);
  const deepestDescendantDistance = descendants.reduce(
    (deepest, task) => Math.max(deepest, distanceFromAncestor(task.id, taskId, tasks)),
    0,
  );
  if (parentDepth + 1 + deepestDescendantDistance > MAX_TASK_DEPTH) {
    throw new ApplicationError("task_nesting_limit_exceeded", 400);
  }
}

function depthOf(taskId: string, tasks: TaskTreeNode[]): number {
  let depth = 0;
  let currentId: string | null = taskId;
  const seen = new Set<string>();

  while (currentId) {
    if (seen.has(currentId)) throw new ApplicationError("task_parent_cycle", 400);
    seen.add(currentId);
    const current = tasks.find((task) => task.id === currentId);
    if (!current) throw new ApplicationError("parent_task_not_found", 404);
    depth += 1;
    currentId = current.parentTaskId;
  }

  return depth;
}

function isDescendant(taskId: string, ancestorId: string, tasks: TaskTreeNode[]): boolean {
  let current = tasks.find((task) => task.id === taskId) ?? null;
  const seen = new Set<string>();

  while (current?.parentTaskId) {
    if (current.parentTaskId === ancestorId) return true;
    if (seen.has(current.parentTaskId)) throw new ApplicationError("task_parent_cycle", 400);
    seen.add(current.parentTaskId);
    current = tasks.find((task) => task.id === current?.parentTaskId) ?? null;
  }

  return false;
}

function descendantTasks(taskId: string, tasks: TaskTreeNode[]): TaskTreeNode[] {
  const descendants: TaskTreeNode[] = [];
  const queue = tasks.filter((task) => task.parentTaskId === taskId);

  while (queue.length) {
    const next = queue.shift();
    if (!next) continue;
    descendants.push(next);
    queue.push(...tasks.filter((task) => task.parentTaskId === next.id));
  }

  return descendants;
}

function distanceFromAncestor(taskId: string, ancestorId: string, tasks: TaskTreeNode[]): number {
  let distance = 0;
  let current = tasks.find((task) => task.id === taskId) ?? null;
  const seen = new Set<string>();

  while (current && current.id !== ancestorId) {
    if (seen.has(current.id)) throw new ApplicationError("task_parent_cycle", 400);
    seen.add(current.id);
    distance += 1;
    current = tasks.find((task) => task.id === current?.parentTaskId) ?? null;
  }

  return distance;
}
