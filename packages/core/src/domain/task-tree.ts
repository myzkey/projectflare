import { ApplicationError } from "./errors";
import type { Task } from "./task";

/**
 * A task's place in its project's tree: a task may sit under another task of its project (its parent), at most
 * `MAX_TASK_DEPTH` levels deep, never under itself or one of its own subtasks.
 */
export type TaskTreeNode = Pick<Task, "id" | "projectId" | "parentTaskId">;

const MAX_TASK_DEPTH = 3;

/**
 * The ids of the tasks a task is inside, outermost first, from its part of the tree: at most `MAX_TASK_DEPTH` of
 * them, stopping at a task met before (a loop in the stored tree) or one the part does not hold.
 */
export function ancestorIdsOf(task: Pick<Task, "id" | "parentTaskId">, tree: readonly TaskTreeNode[]): string[] {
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

export function validateTaskParent(input: {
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
