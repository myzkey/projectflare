import type { Task, TaskTemplate } from "@/shared/api";

/** What the task form starts with, field by field, as its inputs hold them. */
export type TaskFormValues = {
  title: string;
  description: string;
  status: string;
  priority: string;
  assigneeUserId: string;
  /** For the assignee select to show the person while the members load. */
  assigneeName: string;
  categoryName: string;
  /** The name typed for "+ New category…", when that is chosen. */
  newCategoryName?: string;
  startsOn: string;
  dueOn: string;
  milestoneName: string;
  parentTaskId: string;
  tags: string;
  progress: number;
};

export type InitialValuesInput = {
  /** The task being edited: the form starts with what it holds. */
  task?: Task | null;
  /** A task to copy into a new one ("Duplicate"): its content, not its state. */
  source?: Task | null;
  /** The project's first status, where a new task starts. */
  firstStatus?: string | null;
  /** ?status= (a board column's "Add task"), when it names a status of the project. */
  status?: string | null;
  /** ?parent= ("Add subtask"). */
  parentTaskId?: string | null;
  /** A project template's starting values for a new task (title, description, priority, category, tags). */
  template?: TaskTemplate | null;
  /** ?title= (the quick add's "Open the full form"): a new task's title. */
  title?: string | null;
  /** Put after a copied title, such as " (copy)". */
  copySuffix?: string;
};

function fromTask(task: Task): TaskFormValues {
  return {
    title: task.title,
    description: task.description ?? "",
    status: task.status,
    priority: task.priority || "medium",
    assigneeUserId: task.assignee_user_id ?? "",
    assigneeName: task.assignee_name ?? "",
    categoryName: task.category_name ?? "",
    startsOn: task.starts_on?.slice(0, 10) ?? "",
    dueOn: task.due_on?.slice(0, 10) ?? "",
    milestoneName: task.milestone_name ?? "",
    parentTaskId: task.parent_task_id ?? "",
    tags: task.tags.join(", "),
    progress: task.progress ?? 0,
  };
}

/**
 * The task form's starting values: the edited task's own; a copy of `source` that starts over (first status, no
 * progress); or an empty task, in the board column's status and under the parent it was opened for.
 */
export function initialTaskValues(input: InitialValuesInput): TaskFormValues {
  if (input.task) return fromTask(input.task);
  const status = input.status || input.firstStatus || "";
  if (input.source) {
    const copied = fromTask(input.source);
    return {
      ...copied,
      title: `${copied.title}${input.copySuffix ?? ""}`,
      status,
      progress: 0,
      parentTaskId: input.parentTaskId || copied.parentTaskId,
    };
  }
  const template = input.template;
  return {
    title: input.title || template?.title || "",
    description: template?.description ?? "",
    status,
    priority: template?.priority || "medium",
    assigneeUserId: "",
    assigneeName: "",
    categoryName: template?.category_name ?? "",
    startsOn: "",
    dueOn: "",
    milestoneName: "",
    parentTaskId: input.parentTaskId ?? "",
    tags: template?.tags.join(", ") ?? "",
    progress: 0,
  };
}
