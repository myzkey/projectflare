import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo } from "react";
import { workspaceTasksKey } from "./workspace-task-queries";
import { ApiError, api, type Task, type TaskStatusDefinition } from "@/shared/api";
import { registerTaskKeys } from "@/shared/routing";
import { createTaskClassifier } from "../model/task-filters";

const none: never[] = [];

/** Everything loaded for a project starts with this key, so one invalidation refreshes the project. */
export const projectKey = (projectId: string | null) => ["projects", projectId] as const;

const taskKeys = {
  list: (projectId: string | null) => [...projectKey(projectId), "tasks"] as const,
  statuses: (projectId: string | null) => [...projectKey(projectId), "statuses"] as const,
  /** One task read on its own (with its description): under the project, so saving refreshes it too. */
  detail: (projectId: string | null, taskId: string | null) => [...projectKey(projectId), "task", taskId] as const,
};

export function useTasks(projectId: string | null) {
  const query = useQuery({
    queryKey: taskKeys.list(projectId),
    queryFn: async () => {
      const tasks = await api.tasks(projectId ?? "");
      // Task URLs carry their keys: routing learns them with the tasks.
      registerTaskKeys(tasks);
      return tasks;
    },
    enabled: Boolean(projectId),
  });
  return { tasks: query.data ?? (none as Task[]), isPending: query.isPending };
}

/**
 * A task of the project, with its description: the list leaves descriptions out, so the task is read on its own as
 * well. `descriptionPending` while that read has not come back (the description is null until then). A task the list
 * does not have (made after the list was loaded, e.g. by someone else) is taken from that read alone.
 */
export function useTaskWithDescription(projectId: string | null, taskId: string | null) {
  const { tasks, isPending } = useTasks(projectId);
  const listed = taskId ? (tasks.find((candidate) => candidate.id === taskId) ?? null) : null;
  const unlisted = Boolean(projectId && taskId) && !isPending && !listed;
  const detail = useQuery({
    queryKey: taskKeys.detail(projectId, taskId),
    queryFn: async () => {
      const task = await api.task(taskId ?? "").catch((error: unknown) => {
        // Not in the list and not found by id (a key routing has not learned, or a deleted task): not found.
        if (unlisted && error instanceof ApiError && error.status === 404) return null;
        throw error;
      });
      if (task) registerTaskKeys([task]);
      return task;
    },
    enabled: Boolean(projectId && taskId) && (Boolean(listed) || unlisted),
  });
  const read = detail.data && detail.data.id === taskId && detail.data.project_id === projectId ? detail.data : null;
  const base = listed ?? read;
  const description = read && base?.id === read.id ? (read.description ?? null) : null;
  const task = useMemo(() => (base ? { ...base, description } : null), [base, description]);
  return {
    task,
    isPending: isPending || (unlisted && detail.isPending),
    descriptionPending: Boolean(listed) && detail.isPending,
  };
}

export function useTaskStatuses(projectId: string | null) {
  const query = useQuery({
    queryKey: taskKeys.statuses(projectId),
    queryFn: () => api.taskStatuses(projectId ?? ""),
    enabled: Boolean(projectId),
  });
  return query.data ?? (none as TaskStatusDefinition[]);
}

/** Which filter each task matches, and how close its due date is. */
export function useTaskClassifier(projectId: string | null) {
  const statuses = useTaskStatuses(projectId);
  return useMemo(() => createTaskClassifier(statuses), [statuses]);
}

/**
 * Saves part of a task. The change shows right away (e.g. a card dropped on another board column)
 * and is rolled back if saving fails; the project is reloaded afterwards.
 */
export function useUpdateTask(projectId: string | null) {
  const queryClient = useQueryClient();
  const key = taskKeys.list(projectId);
  return useMutation({
    mutationFn: ({ task, patch }: { task: Task; patch: Partial<Task> }) => api.updateTask(task.id, patch),
    onMutate: async ({ task, patch }) => {
      await queryClient.cancelQueries({ queryKey: key });
      const previous = queryClient.getQueryData<Task[]>(key);
      queryClient.setQueryData<Task[]>(key, (current) =>
        current?.map((item) => (item.id === task.id ? { ...item, ...patch } : item)),
      );
      return { previous };
    },
    onError: (_error, _variables, context) => queryClient.setQueryData(key, context?.previous),
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: workspaceTasksKey });
      return queryClient.invalidateQueries({ queryKey: projectKey(projectId) });
    },
  });
}

/** One change to several tasks: one request per project, the list updated at once and restored on failure. */
export function useUpdateTasks(projectId: string | null) {
  const queryClient = useQueryClient();
  const key = taskKeys.list(projectId);
  return useMutation({
    mutationFn: ({ tasks, patch }: { tasks: Task[]; patch: Partial<Task> }) => {
      const byProject = new Map<string, string[]>();
      for (const task of tasks) byProject.set(task.project_id, [...(byProject.get(task.project_id) ?? []), task.id]);
      return Promise.all([...byProject].map(([project, ids]) => api.updateTasks(project, ids, patch)));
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
    onError: (_error, _variables, context) => queryClient.setQueryData(key, context?.previous),
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: workspaceTasksKey });
      return queryClient.invalidateQueries({ queryKey: projectKey(projectId) });
    },
  });
}

/** Creates a task, or replaces the fields of an existing one; resolves to the saved task. */
export function useSaveTask(projectId: string | null) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ taskId, values }: { taskId: string | null; values: Record<string, unknown> }) =>
      taskId ? api.updateTask(taskId, values) : api.createTask(projectId ?? "", values),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: workspaceTasksKey });
      return queryClient.invalidateQueries({ queryKey: projectKey(projectId) });
    },
  });
}
