import { parseTaskKey } from "@projectflare/core/domain/project";
import { type QueryClient, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo } from "react";
import { applySavedTasks, taskKeys } from "./task-cache";
import { forgetTaskListCursor, readTaskList } from "./task-list-changes";
import { categoriesQuery, milestonesQuery, statusesQuery, useTaskReferences } from "./task-references";
import { projectMembersQuery } from "@/entities/member/@x/task";
import { useProjects } from "@/entities/project/@x/task";
import { ApiError, api, type Task, type TaskBody, type TaskStatusDefinition } from "@/shared/api";
import { registerTaskKeys } from "@/shared/routing";
import { taskBodyOf } from "../model/task-body";
import { createTaskClassifier } from "../model/task-filters";

const none: never[] = [];

/** Each list as last joined, and with which joiner: the views reading the same list share one joined copy. */
const joinedLists = new WeakMap<Task[], { joiner: (task: Task) => Task; tasks: Task[] }>();

function joinTaskList(listed: Task[], joiner: (task: Task) => Task): Task[] {
  const last = joinedLists.get(listed);
  if (last?.joiner === joiner) return last.tasks;
  const tasks = listed.map(joiner);
  joinedLists.set(listed, { joiner, tasks });
  return tasks;
}

/** Everything loaded for a project starts with this key, so one invalidation refreshes the project. */

/**
 * The project's task list (up to 10,000 tasks, about 5 MB at the limit): read whole once, then kept in the cache and
 * brought up to date by its changes (readTaskList).
 */
function taskListQuery(projectId: string | null) {
  return {
    queryKey: taskKeys.list(projectId),
    queryFn: async ({ client, signal }: { client: QueryClient; signal: AbortSignal }) => {
      const { tasks, changed } = await readTaskList(client, projectId, signal);
      // Task URLs carry their keys: routing learns them with the tasks.
      registerTaskKeys(changed);
      return tasks;
    },
  };
}

/**
 * The project's task list, each task with its status, category, milestone and assignee named: the list sends them by
 * id, and they are looked up in the project's statuses, categories, milestones and members, read with it
 * (useTaskReferences). No task is given before those have come back (`isPending`), so none is drawn without its
 * names and colours. With `onlyIfCached`, only a list already read (by the list or the board, say) is used and kept
 * fresh: one that is not is not read for this (`cached` false), so a task opened by its link reads only what it
 * shows (useTaskRelatives). Every caller is given the same tasks (the same objects and the same array) while the list
 * and its references stay the same.
 */
export function useTasks(projectId: string | null, options?: { onlyIfCached?: boolean }) {
  const onlyIfCached = options?.onlyIfCached ?? false;
  const query = useQuery({
    ...taskListQuery(projectId),
    enabled: (current) => Boolean(projectId) && (!onlyIfCached || current.state.data !== undefined),
  });
  const references = useTaskReferences(projectId, !onlyIfCached || query.data !== undefined);
  const listed = references.ready ? query.data : undefined;
  const { joiner } = references;
  const tasks = useMemo(() => (listed ? joinTaskList(listed, joiner) : (none as Task[])), [listed, joiner]);
  return { tasks, isPending: query.isPending || !references.ready, cached: listed !== undefined };
}

/** Reads the project's task list when asked (J and K on a task opened by its link), or gives the one in the cache. */
export function useLoadTasks(projectId: string | null) {
  const queryClient = useQueryClient();
  return () => queryClient.fetchQuery(taskListQuery(projectId));
}

/**
 * The tasks around a task (its ancestors, subtasks and the tasks of its dependencies), read on their own: for a task
 * whose project's list is not in the cache. Nothing is read while `enabled` is false.
 */
export function useTaskRelatives(projectId: string | null, taskId: string | null, enabled: boolean) {
  const query = useQuery({
    queryKey: taskKeys.relatives(projectId, taskId),
    queryFn: () => api.taskRelatives(taskId ?? ""),
    enabled: enabled && Boolean(projectId && taskId),
  });
  return { relatives: query.data ?? null, isPending: query.isPending };
}

/**
 * A task of the project, with its description: the list leaves descriptions out, so the task is read on its own as
 * well. `descriptionPending` while that read has not come back (the description is null until then). A task the list
 * does not have (made after the list was loaded, e.g. by someone else), or one opened while the list is not in the
 * cache (by its link), is taken from that read alone; when its URL carries a key routing has not learned yet
 * (PF-142), it is looked up by that key in the project's organization.
 */
export function useTaskWithDescription(projectId: string | null, taskId: string | null) {
  const queryClient = useQueryClient();
  // Only a list already read: a task opened by its link is read on its own, without the project's whole list.
  const { tasks } = useTasks(projectId, { onlyIfCached: true });
  // The organization a key is looked up in: the project's.
  const projects = useProjects();
  const workspaceId = projects.projects.find((project) => project.id === projectId)?.workspace_id ?? null;
  const listed = taskId ? (tasks.find((candidate) => candidate.id === taskId) ?? null) : null;
  const unlisted = Boolean(projectId && taskId) && !projects.isPending && !listed;
  const detail = useQuery({
    queryKey: taskKeys.detail(projectId, taskId),
    queryFn: async () => {
      const task = await readTask(taskId ?? "", unlisted ? { workspaceId } : null);
      if (task) {
        // Found by its key: routing learns it and reads the path again with the task's id, which finds it here.
        if (task.id !== taskId) queryClient.setQueryData(taskKeys.detail(projectId, task.id), task);
        registerTaskKeys([task]);
      }
      return task;
    },
    enabled: Boolean(projectId && taskId) && (Boolean(listed) || unlisted),
  });
  const read =
    detail.data && isTaskOf(detail.data, taskId) && detail.data.project_id === projectId ? detail.data : null;
  const base = listed ?? read;
  const description = read && base?.id === read.id ? (read.description ?? null) : null;
  const task = useMemo(() => (base ? { ...base, description } : null), [base, description]);
  return {
    task,
    isPending: projects.isPending || (unlisted && detail.isPending),
    descriptionPending: Boolean(listed) && detail.isPending,
  };
}

/**
 * The description of a task the project's list has (the list leaves descriptions out), read with the task on its own
 * once asked for: the hover card of the list. Kept with that read, so opening the task afterwards shows it at once.
 */
export function useTaskDescription(projectId: string | null, taskId: string) {
  const detail = useQuery({
    queryKey: taskKeys.detail(projectId, taskId),
    queryFn: () => readTask(taskId, null),
    enabled: Boolean(projectId),
  });
  return { description: detail.data?.description ?? null, isPending: detail.isPending };
}

/**
 * A task read on its own, by its id. One the list does not have either (`unlisted`) may be named by a key routing has
 * not learned (PF-142), as a task opened by its link is: a segment that reads as a key is then looked up by that key
 * in the organization first (no task id reads as one), and by its id only if no task has that key. Null when neither
 * finds it (a deleted task); a task the list has must be found.
 */
export async function readTask(segment: string, unlisted: { workspaceId: string | null } | null): Promise<Task | null> {
  const notFound = (error: unknown) => unlisted !== null && error instanceof ApiError && error.status === 404;
  if (unlisted?.workspaceId && parseTaskKey(segment)) {
    try {
      return await api.taskByKey(unlisted.workspaceId, segment);
    } catch (error) {
      if (!notFound(error)) throw error;
    }
  }
  try {
    return await api.task(segment);
  } catch (error) {
    if (!notFound(error)) throw error;
    return null;
  }
}

/** Whether `segment` (a task id, or a key in any case) names this task. */
export function isTaskOf(task: Task, segment: string | null) {
  return Boolean(segment) && (task.id === segment || task.task_key?.toUpperCase() === segment?.toUpperCase());
}

export function useTaskStatuses(projectId: string | null) {
  const query = useQuery({ ...statusesQuery(projectId), enabled: Boolean(projectId) });
  return query.data ?? (none as TaskStatusDefinition[]);
}

/** Which filter each task matches, and how close its due date is. */
export function useTaskClassifier(projectId: string | null) {
  const statuses = useTaskStatuses(projectId);
  return useMemo(() => createTaskClassifier(statuses), [statuses]);
}

/**
 * Saves part of a task. The change shows right away (e.g. a card dropped on another board column) and is rolled back
 * if saving fails; the saved task then takes its place (applySavedTasks), and the list is read again only after a
 * failure.
 */
export function useUpdateTask(projectId: string | null) {
  const queryClient = useQueryClient();
  const key = taskKeys.list(projectId);
  return useMutation({
    mutationFn: ({ task, patch }: { task: Task; patch: Partial<Task> }) => api.updateTask(task.id, taskBodyOf(patch)),
    onMutate: async ({ task, patch }) => {
      // The task's own read too: a task opened by its link is shown from it alone, without the list.
      const detailKey = taskKeys.detail(projectId, task.id);
      await Promise.all([
        queryClient.cancelQueries({ queryKey: key }),
        queryClient.cancelQueries({ queryKey: detailKey, exact: true }),
      ]);
      const previous = queryClient.getQueryData<Task[]>(key);
      const previousDetail = queryClient.getQueryData<Task | null>(detailKey);
      queryClient.setQueryData<Task[]>(key, (current) =>
        current?.map((item) => (item.id === task.id ? { ...item, ...patch } : item)),
      );
      if (previousDetail) queryClient.setQueryData<Task>(detailKey, { ...previousDetail, ...patch });
      return { previous, previousDetail, detailKey };
    },
    onError: (error, _variables, context) => {
      // Put back as it was before the change: changes read since are not in it, so it is read whole.
      queryClient.setQueryData(key, context?.previous);
      if (context?.previousDetail) queryClient.setQueryData(context.detailKey, context.previousDetail);
      forgetTaskListCursor(queryClient, projectId);
      refreshStaleChoices(queryClient, projectId, error);
      return queryClient.invalidateQueries({ queryKey: key, exact: true });
    },
    onSuccess: (saved, { patch }) => applySavedTasks(queryClient, projectId, [saved], { fields: taskBodyOf(patch) }),
  });
}

/**
 * One change to several tasks: one request per project, the list updated at once and restored on failure (and read
 * again: the tasks before the one that failed were changed); the saved tasks take their places.
 */
export function useUpdateTasks(projectId: string | null) {
  const queryClient = useQueryClient();
  const key = taskKeys.list(projectId);
  return useMutation({
    mutationFn: ({ tasks, patch }: { tasks: Task[]; patch: Partial<Task> }) => {
      const byProject = new Map<string, string[]>();
      for (const task of tasks) byProject.set(task.project_id, [...(byProject.get(task.project_id) ?? []), task.id]);
      return Promise.all(
        [...byProject].map(async ([project, ids]) => ({
          project,
          saved: await api.updateTasks(project, ids, taskBodyOf(patch)),
        })),
      );
    },
    onMutate: async ({ tasks, patch }) => {
      await queryClient.cancelQueries({ queryKey: key });
      const previous = queryClient.getQueryData<Task[]>(key);
      const ids = new Set(tasks.map((task) => task.id));
      queryClient.setQueryData<Task[]>(key, (current) =>
        current?.map((item) => (ids.has(item.id) ? { ...item, ...patch } : item)),
      );
      return { previous };
    },
    onError: (error, _variables, context) => {
      // Put back as it was before the change: changes read since are not in it, so it is read whole.
      queryClient.setQueryData(key, context?.previous);
      forgetTaskListCursor(queryClient, projectId);
      refreshStaleChoices(queryClient, projectId, error);
      return queryClient.invalidateQueries({ queryKey: key, exact: true });
    },
    onSuccess: (results, { patch }) =>
      Promise.all(
        results.map(({ project, saved }) =>
          applySavedTasks(queryClient, project, saved, { fields: taskBodyOf(patch) }),
        ),
      ),
  });
}

/** What saving a task sends: a new task's fields, or an existing task's changed fields. */
export type SaveTaskVariables = {
  taskId: string | null;
  values: TaskBody;
  /** The version the change was made against: a task changed since is not changed (409 task_version_conflict)… */
  expectedVersion?: number;
  /** …unless this says the change made since leaves this one's fields alone: it is then saved on the current task. */
  mergeable?: (current: Task) => boolean;
};

/**
 * A choice that someone else took away meanwhile (a member who left the project, a category or milestone deleted):
 * the saving is refused, and the choices are read again so the one gone is no longer offered.
 */
const staleChoices: Record<string, (projectId: string | null) => { queryKey: readonly unknown[] }> = {
  assignee_not_member: projectMembersQuery,
  assignee_not_project_member: projectMembersQuery,
  task_category_not_found: categoriesQuery,
  task_milestone_not_found: milestonesQuery,
};

function refreshStaleChoices(queryClient: QueryClient, projectId: string | null, error: unknown) {
  const query = error instanceof ApiError ? staleChoices[error.code] : undefined;
  if (query) void queryClient.invalidateQueries({ queryKey: query(projectId).queryKey, exact: true });
}

/** Saves on the current version this many times at most before giving up on a task that keeps changing. */
const saveAttempts = 3;

/** The task as it is now, from a 409 task_version_conflict; null for any other error. */
function conflictedTask(error: unknown): Task | null {
  if (!(error instanceof ApiError) || error.code !== "task_version_conflict") return null;
  const task = error.details.task as Task | undefined;
  return task && typeof task.version === "number" ? task : null;
}

async function saveTask(projectId: string | null, variables: SaveTaskVariables): Promise<Task> {
  const { taskId, values, mergeable } = variables;
  if (!taskId) return api.createTask(projectId ?? "", values);
  let version = variables.expectedVersion;
  for (let attempt = 1; ; attempt++) {
    try {
      return await api.updateTask(taskId, version === undefined ? values : { ...values, expectedVersion: version });
    } catch (error) {
      const current = conflictedTask(error);
      if (!current || attempt >= saveAttempts || !mergeable?.(current)) throw error;
      version = current.version;
    }
  }
}

/** Creates a task, or replaces the fields of an existing one; resolves to the saved task. */
export function useSaveTask(projectId: string | null) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (variables: SaveTaskVariables) => saveTask(projectId, variables),
    onError: (error) => refreshStaleChoices(queryClient, projectId, error),
    onSuccess: (saved, { taskId, values }) =>
      applySavedTasks(queryClient, projectId, [saved], { fields: values, created: !taskId }),
  });
}
