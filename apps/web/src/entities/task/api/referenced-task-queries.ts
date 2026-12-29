import { findTaskReferences, maxTaskKeyLookup, referencedTaskKey } from "@projectflare/core/domain/task-reference";
import { useQuery } from "@tanstack/react-query";
import { useMemo } from "react";
import { useProjects } from "@/entities/project/@x/task";
import { api, type ReferencedTask, referencedTasksKey } from "@/shared/api";
import { registerTaskKeys } from "@/shared/routing";
import { useTasks } from "./task-queries";

const noTasks: ReferencedTask[] = [];

/**
 * The tasks a document's references name (`#12`, `PF-3`, as MarkdownView reports them), for a document of
 * `projectId`: `#12` is the project's task 12. Tasks of the project come from its task list when it is in the cache
 * (no request); the others, and the project's own when its list is not read, come from one request for the whole
 * document (`GET /api/workspaces/:id/tasks/by-key`, at most 50 keys), only for keys of projects the reader can see.
 * Gives each reference's task, null when it names none the reader can see, undefined while it is being looked up.
 */
export function useReferencedTasks(projectId: string | null, references: readonly string[]) {
  const { projects } = useProjects();
  const project = projects.find((item) => item.id === projectId) ?? null;
  const { tasks, cached } = useTasks(projectId, { onlyIfCached: true });

  const keyByText = useMemo(() => {
    const keys = new Map<string, string | null>();
    for (const text of references) {
      const [reference] = findTaskReferences(text);
      keys.set(text, reference && reference.text === text ? referencedTaskKey(reference, project?.key) : null);
    }
    return keys;
  }, [references, project?.key]);

  const listed = useMemo(() => {
    const byKey = new Map<string, ReferencedTask>();
    for (const task of tasks) if (task.task_key) byKey.set(task.task_key, task);
    return byKey;
  }, [tasks]);

  const visibleKeys = useMemo(() => new Set(projects.flatMap((item) => (item.key ? [item.key] : []))), [projects]);
  const workspaceId = project?.workspace_id ?? null;
  const asked = useMemo(() => {
    const keys = new Set<string>();
    for (const key of keyByText.values()) {
      if (!key) continue;
      const projectKey = key.slice(0, key.lastIndexOf("-"));
      // The project's whole list is here: a number it does not hold names no task.
      if (cached && projectKey === project?.key) continue;
      if (visibleKeys.has(projectKey)) keys.add(key);
    }
    return [...keys].sort().slice(0, maxTaskKeyLookup);
  }, [keyByText, cached, project?.key, visibleKeys]);

  const query = useQuery({
    queryKey: referencedTasksKey(workspaceId, asked),
    queryFn: async () => {
      const response = await api.tasksByKey(workspaceId ?? "", asked);
      // A task opened from a reference gets its key in the URL.
      registerTaskKeys(response.tasks);
      return response.tasks;
    },
    enabled: Boolean(workspaceId) && asked.length > 0,
    placeholderData: (previous) => previous,
  });
  const found = query.data ?? noTasks;
  const pending = query.isPending && asked.length > 0;

  return useMemo(() => {
    const byKey = new Map(found.map((task) => [task.task_key, task]));
    return (text: string): ReferencedTask | null | undefined => {
      const key = keyByText.get(text);
      if (!key) return key === undefined ? undefined : null;
      const task = listed.get(key) ?? byKey.get(key);
      if (task) return task;
      return pending && asked.includes(key) ? undefined : null;
    };
  }, [found, keyByText, listed, pending, asked]);
}
