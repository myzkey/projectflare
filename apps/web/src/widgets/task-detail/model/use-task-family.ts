import { useMemo } from "react";
import { useDependencies } from "@/entities/dependency";
import { useTaskRelatives, useTasks } from "@/entities/task";
import type { Task, TaskAncestor } from "@/shared/api";

/** The tasks around a task, as its detail shows them. */
export type TaskFamily = {
  /** The tasks it is inside, from the outermost to its parent. */
  ancestors: Pick<TaskAncestor, "id" | "title">[];
  /** Its subtasks, in the list's order. */
  children: Task[];
  /** The tasks it waits for, and those waiting for it. */
  waitsFor: Task[];
  blocks: Task[];
  /** While these are still being read: the "+ Subtask" and "+ Dependency" buttons wait for them. */
  isPending: boolean;
  /** A task's title, from those known here (the project's list when it is in the cache): the timeline's names. */
  titleOf(id: string): string | null;
};

const none: never[] = [];

/** The tasks a task is inside, from the outermost to its parent, from the project's list. */
function ancestorsOf(task: Pick<Task, "id" | "parent_task_id">, tasks: readonly Task[]): Task[] {
  const chain: Task[] = [];
  const seen = new Set([task.id]);
  for (let id = task.parent_task_id; id && !seen.has(id);) {
    seen.add(id);
    const parent = tasks.find((candidate) => candidate.id === id);
    if (!parent) break;
    chain.unshift(parent);
    id = parent.parent_task_id;
  }
  return chain;
}

/**
 * The tasks around a task: from the project's list when the list or the board has it in the cache (as before), or
 * else from one small read of them alone (GET /api/tasks/:taskId/relatives), so a task opened by its link does not
 * read the project's whole list (up to 10,000 tasks) to show one task. Nothing is read without a task.
 */
export function useTaskFamily(task: Task | null): TaskFamily {
  const projectId = task?.project_id ?? null;
  const { tasks, cached } = useTasks(projectId, { onlyIfCached: true });
  const { relatives } = useTaskRelatives(projectId, task?.id ?? null, !cached);
  // The project's dependencies name the tasks of the list; the relatives' read has its own.
  const dependencies = useDependencies(cached ? projectId : null);
  return useMemo(() => {
    if (task && cached) {
      const find = (id: string) => tasks.find((candidate) => candidate.id === id);
      const pick = (ids: string[]) => ids.flatMap((id) => find(id) ?? []);
      return {
        ancestors: ancestorsOf(task, tasks),
        children: tasks.filter((candidate) => candidate.parent_task_id === task.id),
        waitsFor: pick(dependencies.filter((link) => link.task_id === task.id).map((link) => link.depends_on_task_id)),
        blocks: pick(dependencies.filter((link) => link.depends_on_task_id === task.id).map((link) => link.task_id)),
        isPending: false,
        titleOf: (id: string) => find(id)?.title ?? null,
      };
    }
    const known = relatives
      ? [...relatives.ancestors, ...relatives.children, ...relatives.waits_for, ...relatives.blocks]
      : none;
    return {
      ancestors: relatives?.ancestors ?? none,
      children: relatives?.children ?? none,
      waitsFor: relatives?.waits_for ?? none,
      blocks: relatives?.blocks ?? none,
      isPending: !relatives,
      titleOf: (id: string) => (id === task?.id ? task.title : (known.find((item) => item.id === id)?.title ?? null)),
    };
  }, [cached, tasks, dependencies, relatives, task]);
}
