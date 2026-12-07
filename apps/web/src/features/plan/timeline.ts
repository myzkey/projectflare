import type { Task } from "@projectflare/admin";

export function timelineBounds(tasks: Task[]) {
  const dates = tasks
    .flatMap((task) => [task.starts_on, task.due_on].filter(Boolean))
    .map((date) => new Date(String(date)).getTime());
  const min = dates.length ? Math.min(...dates) : Date.now();
  const max = dates.length ? Math.max(...dates) : Date.now() + 86_400_000;
  return { min, span: Math.max(1, max - min) };
}

export function timelinePosition(task: Task, bounds: { min: number; span: number }) {
  const start = task.starts_on ? new Date(task.starts_on).getTime() : bounds.min;
  const end = task.due_on ? new Date(task.due_on).getTime() : start + 86_400_000;
  const left = Math.max(0, ((start - bounds.min) / bounds.span) * 100);
  const width = Math.max(5, ((end - start) / bounds.span) * 100);
  return { left, width };
}
