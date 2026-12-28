/**
 * The project's task list kept up to date by its changes: once read whole, the list stays in the cache, and each read
 * after it (an invalidation, a reconnect, the list going stale) asks only for the tasks written since
 * (GET /api/projects/:projectId/tasks?changedSince=<cursor>) and takes them into the cached copy. The list is read
 * whole again when there is no copy or cursor, when the server says the changes cannot stand for it (`reset`), or
 * when they would make it longer than a whole read can be (`maxTasksPerProject`).
 */
import { maxTasksPerProject } from "@projectflare/core/domain/task-input";
import type { QueryClient } from "@tanstack/react-query";
import { api, type Task, type TaskStatusDefinition } from "@/shared/api";
import { compareListedTasks, listedTask, taskKeys } from "./task-cache";

/** The cursor each project's cached list was read at, per query client (tests make several). */
const cursors = new WeakMap<QueryClient, Map<string | null, string>>();

function cursorsOf(queryClient: QueryClient) {
  let byProject = cursors.get(queryClient);
  if (!byProject) cursors.set(queryClient, (byProject = new Map()));
  return byProject;
}

/**
 * The list is read whole next time: for a cached copy put back to what it was before (a change that failed), which
 * may miss changes the cursor has passed, or one whose order the changes cannot tell (a status moved).
 */
export function forgetTaskListCursor(queryClient: QueryClient, projectId: string | null) {
  cursors.get(queryClient)?.delete(projectId);
}

/**
 * The cached list with the changed tasks in it: each listed one replaced unless the list holds a newer version
 * (listedTask), a new one added, and the whole put in the list's order again (status place by the project's
 * `statuses`, as withSavedTasks). Tasks that did not change keep their objects; no change gives `list` itself.
 */
export function withTaskChanges(
  list: Task[],
  changed: Task[],
  statuses?: Pick<TaskStatusDefinition, "id" | "position">[],
): Task[] {
  if (!changed.length) return list;
  const byId = new Map(changed.map((task) => [task.id, task]));
  const next = list.map((held) => {
    const found = byId.get(held.id);
    if (!found) return held;
    byId.delete(held.id);
    return listedTask(found, held);
  });
  for (const added of byId.values()) next.push(listedTask(added));
  const places = statuses && new Map(statuses.map((status) => [status.id, status.position]));
  const place = places ? (task: Task) => places.get(task.status) : undefined;
  // Mostly in order already: the sort's work is about the length of the list.
  return next.sort((a, b) => compareListedTasks(a, b, place));
}

/**
 * The project's list as it is now: the changes since the cached copy's cursor taken into that copy, or the list read
 * whole (see the top of this file). A read cancelled on its way (a change that starts cancels the list's reads)
 * leaves the cursor as it was, since its answer is not kept.
 */
export async function readTaskList(queryClient: QueryClient, projectId: string | null, signal?: AbortSignal) {
  const key = taskKeys.list(projectId);
  const byProject = cursorsOf(queryClient);
  const cursor = byProject.get(projectId);
  if (cursor !== undefined && queryClient.getQueryData<Task[]>(key)) {
    const changes = await api.taskChanges(projectId ?? "", cursor);
    // The copy as it is now: a change answered meanwhile is in it, and an older version does not replace it.
    const held = queryClient.getQueryData<Task[]>(key);
    if (!changes.reset && held) {
      const statuses = queryClient.getQueryData<TaskStatusDefinition[]>(taskKeys.statuses(projectId));
      const next = withTaskChanges(held, changes.tasks, statuses);
      if (next.length <= maxTasksPerProject) {
        if (!signal?.aborted) byProject.set(projectId, changes.cursor);
        return { tasks: next, changed: changes.tasks };
      }
    }
  }
  byProject.delete(projectId);
  const read = await api.tasks(projectId ?? "");
  if (read.cursor !== null && !signal?.aborted) byProject.set(projectId, read.cursor);
  return { tasks: read.tasks, changed: read.tasks };
}
