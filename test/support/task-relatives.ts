/**
 * GET /api/tasks/:taskId/relatives for a mocked API, made from the project's task list as the server makes it from
 * the database: the ancestors outermost first (id, key, title), the subtasks, and both sides of the dependencies.
 */
type ListedTask = { id: string; title: string; parent_task_id: string | null; task_key?: string | null };
type Dependency = { task_id: string; depends_on_task_id: string };

export function relativesFrom(
  tasks: readonly ListedTask[],
  taskId: string,
  dependencies: readonly Dependency[] = [],
): unknown {
  const task = tasks.find((candidate) => candidate.id === taskId);
  if (!task) return null;
  const find = (id: string) => tasks.find((candidate) => candidate.id === id);
  const ancestors = [];
  for (let parent = task.parent_task_id ? find(task.parent_task_id) : undefined; parent;) {
    ancestors.unshift({ id: parent.id, task_key: parent.task_key ?? null, title: parent.title });
    parent = parent.parent_task_id ? find(parent.parent_task_id) : undefined;
  }
  const pick = (ids: string[]) => ids.flatMap((id) => find(id) ?? []);
  return {
    ancestors,
    children: tasks.filter((candidate) => candidate.parent_task_id === taskId),
    waits_for: pick(dependencies.filter((link) => link.task_id === taskId).map((link) => link.depends_on_task_id)),
    blocks: pick(dependencies.filter((link) => link.depends_on_task_id === taskId).map((link) => link.task_id)),
  };
}
