import type { Milestone, ProjectMember, Task, TaskCategory, TaskStatusDefinition } from "@/shared/api";

/**
 * What a project's task list refers to by id. The list (GET /api/projects/:id/tasks) sends each task's status,
 * category, milestone and assignee by id only; their names, colours and flags come from these. Undefined: that read
 * failed, so the tasks keep what they carry themselves.
 */
export type TaskReferences = {
  statuses: TaskStatusDefinition[] | undefined;
  categories: TaskCategory[] | undefined;
  milestones: Milestone[] | undefined;
  members: ProjectMember[] | undefined;
};

/** The fields the list leaves out and `joinTaskReferences` fills in. */
type ReferencedFields = Pick<
  Task,
  | "status_name"
  | "status_color"
  | "status_position"
  | "status_is_done"
  | "status_is_archived"
  | "category_name"
  | "category_color"
  | "milestone_name"
  | "milestone_due_on"
  | "assignee_name"
>;

const byId = <T extends { id: string }>(items: T[] | undefined) =>
  items && new Map(items.map((item) => [item.id, item]));

/**
 * A function that gives a listed task with its status, category, milestone and assignee named, as a task read on its
 * own has them, so views read the same fields whichever way a task came. What the references say wins (a task changed
 * in place keeps its ids current, not its names); what they do not know is taken from the task itself: a category
 * a change just made (its answer names it before the categories are read again), an assignee who is no longer a
 * member (the list names those). Each task is joined once, while the references stay the same: a task that did not
 * change keeps its object, so what is drawn from it is not drawn again.
 */
export function createTaskJoiner(references: TaskReferences): (task: Task) => Task {
  const statuses = byId(references.statuses);
  const categories = byId(references.categories);
  const milestones = byId(references.milestones);
  const members = references.members && new Map(references.members.map((member) => [member.user_id, member]));
  const joined = new WeakMap<Task, Task>();

  function fields(task: Task): Partial<ReferencedFields> {
    const out: Partial<ReferencedFields> = {};
    if (statuses) {
      const status = statuses.get(task.status);
      out.status_name = status?.name ?? null;
      out.status_color = status?.color ?? null;
      out.status_position = status?.position ?? null;
      out.status_is_done = status ? status.is_done : null;
      out.status_is_archived = status ? status.is_archived : null;
    }
    const category = task.category_id ? categories?.get(task.category_id) : undefined;
    out.category_name = task.category_id ? (category?.name ?? task.category_name ?? null) : null;
    out.category_color = task.category_id ? (category?.color ?? task.category_color ?? null) : null;
    const milestone = task.milestone_id ? milestones?.get(task.milestone_id) : undefined;
    out.milestone_name = task.milestone_id ? (milestone?.name ?? task.milestone_name ?? null) : null;
    out.milestone_due_on = task.milestone_id ? (milestone ? milestone.due_on : (task.milestone_due_on ?? null)) : null;
    const member = task.assignee_user_id ? members?.get(task.assignee_user_id) : undefined;
    out.assignee_name = task.assignee_user_id
      ? member
        ? member.name || member.email
        : (task.assignee_name ?? null)
      : null;
    return out;
  }

  return (task) => {
    let out = joined.get(task);
    if (!out) {
      out = { ...task, ...fields(task) };
      joined.set(task, out);
    }
    return out;
  };
}
