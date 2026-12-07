import type { Task, TaskStatusDefinition } from "@projectflare/admin";

export function uniqueTaskValues(tasks: Task[], key: "assignee_name" | "category_name" | "milestone_name"): string[] {
  return [...new Set(tasks.map((task) => task[key]?.trim()).filter((value): value is string => Boolean(value)))];
}

export function flattenTasks(tasks: Task[]): Array<{ task: Task; depth: number }> {
  const ordered: Array<{ task: Task; depth: number }> = [];
  const byParent = new Map<string | null, Task[]>();

  for (const task of tasks) {
    const siblings = byParent.get(task.parent_task_id) ?? [];
    siblings.push(task);
    byParent.set(task.parent_task_id, siblings);
  }

  const visit = (parentId: string | null, depth: number, seen: Set<string>) => {
    for (const task of byParent.get(parentId) ?? []) {
      if (seen.has(task.id)) continue;
      ordered.push({ task, depth });
      visit(task.id, depth + 1, new Set([...seen, task.id]));
    }
  };

  visit(null, 0, new Set());

  for (const task of tasks) {
    if (!ordered.some((item) => item.task.id === task.id)) ordered.push({ task, depth: 0 });
  }

  return ordered;
}

export function statusColor(task: Task, statuses: TaskStatusDefinition[]) {
  return statuses.find((status) => status.id === task.status)?.color ?? "#64748b";
}
