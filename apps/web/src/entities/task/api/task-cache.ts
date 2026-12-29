/**
 * What a task change does to the cache. The answer to a change carries the saved task (with its description), so the
 * project's task list, the task's own read and the lists across projects take it in place: the project's whole list
 * (up to 10,000 tasks) is not read again after every change. Only what the saved task cannot tell is invalidated:
 * the task's timeline, the dependency list when a title changes, the counts in the sidebar when a change can move a
 * task in or out of them. Totals shown elsewhere (metrics, the report, milestone and category counts) are marked
 * stale and read again when next shown.
 */
import { taskSortDefaults } from "@projectflare/core/domain/task-query";
import type { QueryClient } from "@tanstack/react-query";
import {
  projectKey,
  projectQueryKey,
  projectSegment,
  projectSegmentOf,
  type ProjectSegment,
  type Task,
  type TaskBody,
  type TaskRelatives,
  type TaskStatusDefinition,
} from "@/shared/api";
import { registerTaskKeys } from "@/shared/routing";
import { workspaceTasksKey } from "./workspace-task-queries";

export const taskKeys = {
  list: (projectId: string | null) => projectQueryKey(projectId, projectSegment.tasks),
  statuses: (projectId: string | null) => projectQueryKey(projectId, projectSegment.statuses),
  /** One task read on its own (with its description). */
  detail: (projectId: string | null, taskId: string | null) =>
    [...projectQueryKey(projectId, projectSegment.task), taskId] as const,
  timeline: (projectId: string | null, taskId: string | null) =>
    [...projectQueryKey(projectId, projectSegment.taskTimeline), taskId] as const,
  /** The tasks around one (its ancestors, subtasks and dependencies' tasks), read when the project's list is not. */
  relatives: (projectId: string | null, taskId: string | null) =>
    [...projectQueryKey(projectId, projectSegment.taskRelatives), taskId] as const,
  dependencies: (projectId: string | null) => projectQueryKey(projectId, projectSegment.dependencies),
};

/** A task as the answer to a change gives it: the whole task, or (the demo saves nothing) only what changed. */
export type SavedTask = Partial<Task> & { id: string };

/**
 * Whether an answer is a whole task (as the API gives it), not only the change echoed back (the demo saves nothing
 * and answers with what changed): only a whole one can stand in the lists.
 */
function isWholeTask(saved: SavedTask): saved is Task {
  return (
    typeof saved.project_id === "string" &&
    typeof saved.title === "string" &&
    typeof saved.status === "string" &&
    Array.isArray(saved.tags)
  );
}

/** Totals over the project's tasks: stale after a change, read again when next shown. */
const projectTotals = new Set<unknown>([
  projectSegment.metrics,
  projectSegment.report,
  projectSegment.milestones,
  projectSegment.categories,
  projectSegment.notifications,
  projectSegment.automationRuns,
] satisfies ProjectSegment[]);

/** Fields of a change (as the API takes it: TaskBody) that can move a task in or out of "my open tasks" or the counts. */
const listedFields = ["status", "assigneeUserId", "dueOn"] satisfies (keyof TaskBody)[];

/** Fields that name a category or milestone, which the server makes when the project has none by that name. */
const namingFields = ["categoryName", "milestoneName"] satisfies (keyof TaskBody)[];

/**
 * The saved task as the project's list holds it: without its description, which the list leaves out (null). What the
 * answer leaves out is kept from the listed task.
 */
export function listedTask(saved: SavedTask, listed?: Task): Task {
  // An answer that comes after a later one's (two quick changes) does not put the older task back.
  if (listed && isOlder(saved, listed)) return listed;
  return { ...listed, ...saved, description: null } as Task;
}

/** Whether `saved` is an older version of the task than `held`. */
const isOlder = (saved: SavedTask, held: Partial<Task>) =>
  typeof saved.version === "number" && typeof held.version === "number" && saved.version < held.version;

/** Where a task's status places it in the list (null: not a status the project has). */
type StatusPlace = (task: Task) => number | null | undefined;

/** The place a task carries itself (a task read on its own; the project's list sends statuses by id only). */
const ownPlace: StatusPlace = (task) => task.status_position;

/**
 * The order of a project's list, as the server gives it: status place, due date, when made, id. `place` reads where a
 * task's status puts it: the project's statuses, for the tasks of its list (see withSavedTasks).
 */
export function compareListedTasks(a: Task, b: Task, place: StatusPlace = ownPlace): number {
  const position = (task: Task) => place(task) ?? taskSortDefaults.statusPosition;
  const due = (task: Task) => task.due_on ?? taskSortDefaults.dueOn;
  const text = (left: string, right: string) => (left < right ? -1 : left > right ? 1 : 0);
  return (
    position(a) - position(b) ||
    text(due(a), due(b)) ||
    text(a.created_at ?? "", b.created_at ?? "") ||
    text(a.id, b.id)
  );
}

/**
 * The project's list with the saved tasks in it: each listed one replaced and moved to where the list's order puts
 * it now (a new status, a new due date), the others left as they are. A task the list does not have is added only
 * when `added` (a new task); undefined (not loaded) stays undefined. The list's tasks name their status by id only,
 * so the places come from the project's `statuses` (read with the list); without them, from what each task carries.
 */
export function withSavedTasks(
  list: Task[] | undefined,
  saved: SavedTask[],
  added = false,
  statuses?: Pick<TaskStatusDefinition, "id" | "position">[],
): Task[] | undefined {
  if (!list) return list;
  const places = statuses && new Map(statuses.map((status) => [status.id, status.position]));
  const place: StatusPlace = places ? (task) => places.get(task.status) : ownPlace;
  let next = list;
  for (const task of saved) {
    const index = next.findIndex((candidate) => candidate.id === task.id);
    if (index < 0 && !added) continue;
    const entry = listedTask(task, index < 0 ? undefined : next[index]);
    const rest = index < 0 ? next : next.filter((_, at) => at !== index);
    const at = rest.findIndex((candidate) => compareListedTasks(entry, candidate, place) < 0);
    next = at < 0 ? [...rest, entry] : [...rest.slice(0, at), entry, ...rest.slice(at)];
  }
  return next;
}

/** A list across projects (`{ tasks, truncated }`) with the saved tasks it has replaced, in place; any other data as is. */
export function withSavedWorkspaceTasks<T>(data: T, saved: SavedTask[]): T {
  if (!data || typeof data !== "object" || !Array.isArray((data as { tasks?: unknown }).tasks)) return data;
  const byId = new Map(saved.map((task) => [task.id, task]));
  const list = data as unknown as { tasks: Task[] };
  if (!list.tasks.some((task) => byId.has(task.id))) return data;
  return {
    ...data,
    tasks: list.tasks.map((task) => {
      const found = byId.get(task.id);
      return found ? listedTask(found, task) : task;
    }),
  };
}

/**
 * The tasks around a task with the saved ones in place: a subtask or a dependency's task replaced (as the list holds
 * it), an ancestor's title and key renewed. Where a task goes (a new parent) is not told here: see takeIn.
 */
export function withSavedRelatives(data: TaskRelatives | undefined, saved: SavedTask[]): TaskRelatives | undefined {
  if (!data) return data;
  const byId = new Map(saved.map((task) => [task.id, task]));
  if (![...data.ancestors, ...data.children, ...data.waits_for, ...data.blocks].some((task) => byId.has(task.id))) {
    return data;
  }
  const replace = (tasks: Task[]) =>
    tasks.map((task) => {
      const found = byId.get(task.id);
      return found ? listedTask(found, task) : task;
    });
  return {
    ancestors: data.ancestors.map((ancestor) => {
      const found = byId.get(ancestor.id);
      return found
        ? { ...ancestor, title: found.title ?? ancestor.title, task_key: found.task_key ?? ancestor.task_key }
        : ancestor;
    }),
    children: replace(data.children),
    waits_for: replace(data.waits_for),
    blocks: replace(data.blocks),
  };
}

/** What a change sent, for which keys to refresh: the fields, and whether it made the tasks. */
export type TaskChange = { fields: TaskBody; created?: boolean };

const sends = (change: TaskChange, keys: string[]) =>
  Boolean(change.created) || keys.some((key) => Object.hasOwn(change.fields, key));

/**
 * Takes the saved tasks of one project into the cache and refreshes only what they cannot tell. An answer that is not
 * a whole task reloads the project as before; the promise settles once that reload has (none to wait for otherwise).
 */
export function applySavedTasks(
  queryClient: QueryClient,
  projectId: string | null,
  answers: SavedTask[],
  change: TaskChange,
) {
  // An answer that is not a whole task cannot be taken in: the project and the lists across projects are read again.
  const reload = answers.some((answer) => !isWholeTask(answer))
    ? Promise.all([
        queryClient.invalidateQueries({ queryKey: workspaceTasksKey }),
        queryClient.invalidateQueries({ queryKey: projectKey(projectId) }),
      ])
    : undefined;
  const saved = answers.filter(isWholeTask);
  if (saved.length) takeIn(queryClient, projectId, saved, change);
  return reload;
}

function takeIn(queryClient: QueryClient, projectId: string | null, saved: Task[], change: TaskChange) {
  const created = Boolean(change.created);
  // Task URLs carry their keys: routing learns the new ones here, as the list's read does.
  registerTaskKeys(saved);
  const listKey = taskKeys.list(projectId);
  const statuses = queryClient.getQueryData<TaskStatusDefinition[]>(taskKeys.statuses(projectId));
  queryClient.setQueryData<Task[]>(listKey, (list) => withSavedTasks(list, saved, created, statuses));
  for (const task of saved) {
    // The task's own read keeps its description; the answer has the whole one.
    queryClient.setQueryData<Task | null>(taskKeys.detail(projectId, task.id), (read) =>
      (read || created) && !(read && isOlder(task, read)) ? ({ ...read, ...task } as Task) : read,
    );
  }
  queryClient.setQueriesData({ queryKey: workspaceTasksKey }, (data: unknown) => withSavedWorkspaceTasks(data, saved));
  // The tasks around a task read without the list: the saved ones in place; a new subtask or a moved one changes
  // which tasks are where, so those reads (each a few rows) are read again.
  const relativesKey = projectQueryKey(projectId, projectSegment.taskRelatives);
  queryClient.setQueriesData<TaskRelatives>({ queryKey: relativesKey }, (data) => withSavedRelatives(data, saved));
  if (sends(change, ["parentTaskId"])) void queryClient.invalidateQueries({ queryKey: relativesKey });

  // A list that never loaded (its read was cancelled when the change started) is read now, as before.
  if (queryClient.getQueryState(listKey) && queryClient.getQueryData(listKey) === undefined) {
    void queryClient.invalidateQueries({ queryKey: listKey, exact: true });
  }
  if (!created) {
    // Each change is in the task's history.
    for (const task of saved) void queryClient.invalidateQueries({ queryKey: taskKeys.timeline(projectId, task.id) });
  }
  // A category or milestone named by the change may have been made: the form's choices show it now.
  const named = namingFields.filter((key) => {
    const value = change.fields[key];
    return typeof value === "string" && value.trim() !== "";
  });
  for (const key of named) {
    const segment = key === "categoryName" ? projectSegment.categories : projectSegment.milestones;
    void queryClient.invalidateQueries({ queryKey: projectQueryKey(projectId, segment) });
  }
  void queryClient.invalidateQueries({
    queryKey: projectKey(projectId),
    predicate: (query) => projectTotals.has(projectSegmentOf(query.queryKey)),
    refetchType: "none",
  });
  // The sidebar's counts and "my open tasks" are on every page: read again when a task may move in or out of them;
  // otherwise the lists across projects took the task in above and are read again when next shown.
  void queryClient.invalidateQueries({
    queryKey: workspaceTasksKey,
    refetchType: sends(change, listedFields) ? "active" : "none",
  });
}
