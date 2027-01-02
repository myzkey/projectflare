import type { Task } from "@/shared/api";

export const taskSorts = [
  "default",
  "due",
  "priority",
  "title",
  "status",
  "assignee",
  "key",
  "starts",
  "created",
  "updated",
] as const;
export type TaskSort = (typeof taskSorts)[number];

export const taskGroupings = ["none", "status", "milestone", "category", "assignee"] as const;
export type TaskGrouping = (typeof taskGroupings)[number];

const priorityRank: Record<string, number> = { urgent: 0, high: 1, medium: 2, low: 3 };

export type TaskSortOptions = {
  /** Last first (latest due date, lowest priority, Z to A); tasks without a value stay last either way. */
  descending?: boolean;
  /** The project's statuses in order, for sorting by status. */
  statusOrder?: readonly string[];
};

/**
 * Tasks in the chosen order; "default" keeps the API's. Tasks without the value (no due date, nobody assigned)
 * come last, whichever way; equal tasks keep their order.
 */
export function sortTasks(tasks: Task[], sort: TaskSort, locale = "en", options: TaskSortOptions = {}): Task[] {
  if (sort === "default") return tasks;
  const collator = new Intl.Collator(locale);
  const statusIndex = new Map(options.statusOrder?.map((id, index) => [id, index]));
  const keyOf = (task: Task): string | number | null => {
    if (sort === "due") return task.due_on || null;
    if (sort === "priority") return priorityRank[task.priority] ?? 2;
    if (sort === "status") return statusIndex.get(task.status) ?? Number.MAX_SAFE_INTEGER;
    if (sort === "assignee") return task.assignee_name || null;
    if (sort === "key") return task.number ?? null;
    if (sort === "starts") return task.starts_on || null;
    if (sort === "created") return task.created_at || null;
    if (sort === "updated") return task.updated_at || null;
    return task.title;
  };
  const direction = options.descending ? -1 : 1;
  return tasks
    .map((task) => ({ task, key: keyOf(task) }))
    .sort((a, b) => {
      if (a.key === null || b.key === null) return a.key === b.key ? 0 : a.key === null ? 1 : -1;
      const order =
        typeof a.key === "number" && typeof b.key === "number"
          ? a.key - b.key
          : collator.compare(String(a.key), String(b.key));
      return order * direction;
    })
    .map(({ task }) => task);
}

/** Whether a task is someone's: "all", "me" (`meId`), "none" (unassigned) or a member's id. */
export function matchesAssignee(task: Task, assignee: string, meId: string | null) {
  if (assignee === "all") return true;
  if (assignee === "none") return !task.assignee_user_id;
  if (assignee === "me") return Boolean(meId) && task.assignee_user_id === meId;
  return task.assignee_user_id === assignee;
}

/** Whether a task is in a milestone: "all", "none" (in none) or a milestone's id. */
export function matchesMilestone(task: Task, milestone: string) {
  if (milestone === "all") return true;
  if (milestone === "none") return !task.milestone_id;
  return task.milestone_id === milestone;
}

/** Whether a task is in a category: "all", "none" (in none) or a category's id. */
export function matchesCategory(task: Task, category: string) {
  if (category === "all") return true;
  if (category === "none") return !task.category_id;
  return task.category_id === category;
}

/** The categories the tasks are in, by name, for the category filter. */
function taskCategories(tasks: Task[]): Array<{ id: string; name: string; color: string | null }> {
  const categories = new Map<string, { id: string; name: string; color: string | null }>();
  for (const task of tasks) {
    if (task.category_id && !categories.has(task.category_id)) {
      categories.set(task.category_id, {
        id: task.category_id,
        name: task.category_name || task.category_id,
        color: task.category_color ?? null,
      });
    }
  }
  return [...categories.values()].sort((a, b) => a.name.localeCompare(b.name));
}

/** The milestones the tasks are in, by due date, for the milestone filter. */
function taskMilestones(tasks: Task[]): Array<{ id: string; name: string }> {
  const milestones = new Map<string, { id: string; name: string; due: string }>();
  for (const task of tasks) {
    if (task.milestone_id && !milestones.has(task.milestone_id)) {
      milestones.set(task.milestone_id, {
        id: task.milestone_id,
        name: task.milestone_name || task.milestone_id,
        due: task.milestone_due_on ?? "",
      });
    }
  }
  return [...milestones.values()]
    .sort((a, b) => a.due.localeCompare(b.due) || a.name.localeCompare(b.name))
    .map(({ id, name }) => ({ id, name }));
}

/** The people tasks are assigned to, by name, for the assignee filter. */
function taskAssignees(tasks: Task[]): Array<{ id: string; name: string }> {
  const people = new Map<string, string>();
  for (const task of tasks) {
    if (task.assignee_user_id && !people.has(task.assignee_user_id)) {
      people.set(task.assignee_user_id, task.assignee_name || task.assignee_user_id);
    }
  }
  return [...people].map(([id, name]) => ({ id, name })).sort((a, b) => a.name.localeCompare(b.name));
}

/** One choice of a filter: what it is in the link (`value`) and how it reads. `named`: one the tasks name. */
export type FilterChoice = { value: string; label: string; named?: true };

/**
 * A filter's choices: the fixed ones, then those the tasks name. A link may choose one that no task here has any
 * more: it is kept (under its id) so the control shows the truth.
 */
function filterChoices(
  fixed: FilterChoice[],
  named: Array<{ id: string; name: string }>,
  value: string,
): FilterChoice[] {
  const choices = [...fixed, ...named.map(({ id, name }) => ({ value: id, label: name, named: true as const }))];
  return choices.some((choice) => choice.value === value) ? choices : [...choices, { value, label: value }];
}

/** Whose tasks: anyone's, mine, unassigned, or one person's (of those the tasks are assigned to). */
export function assigneeChoices(tasks: Task[], value: string, labels: { all: string; me: string; none: string }) {
  return filterChoices(
    [
      { value: "all", label: labels.all },
      { value: "me", label: labels.me },
      { value: "none", label: labels.none },
    ],
    taskAssignees(tasks),
    value,
  );
}

/** All, those with none, or one of `named`; null (the filter is left out) where the tasks name none and none is chosen. */
function optionalChoices(
  named: Array<{ id: string; name: string }>,
  value: string,
  labels: { all: string; none: string },
) {
  if (!named.length && value === "all") return null;
  return filterChoices(
    [
      { value: "all", label: labels.all },
      { value: "none", label: labels.none },
    ],
    named,
    value,
  );
}

/** Which milestone's tasks; null where no task has a milestone, unless a link chose one. */
export const milestoneChoices = (tasks: Task[], value: string, labels: { all: string; none: string }) =>
  optionalChoices(taskMilestones(tasks), value, labels);

/** Which category's tasks; null where no task has a category, unless a link chose one. */
export const categoryChoices = (tasks: Task[], value: string, labels: { all: string; none: string }) =>
  optionalChoices(taskCategories(tasks), value, labels);
