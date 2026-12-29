import type { Task, TaskBody } from "@/shared/api";

/** The task's fields a change can send, by their name in the task and in the request. */
const sentFields = {
  title: "title",
  description: "description",
  status: "status",
  priority: "priority",
  progress: "progress",
  assignee_user_id: "assigneeUserId",
  starts_on: "startsOn",
  due_on: "dueOn",
  parent_task_id: "parentTaskId",
  category_id: "categoryId",
  milestone_id: "milestoneId",
  tags: "tags",
} as const satisfies Partial<Record<keyof Task, keyof TaskBody>>;

/**
 * A change made to the task as the lists hold it (the board, the properties, the Gantt), as the API takes it. What
 * only shows the change at once (the assignee's or category's name and colour) stays in the cache: the server goes
 * by the ids.
 */
export function taskBodyOf(patch: Partial<Task>): TaskBody {
  const body: Record<string, unknown> = {};
  for (const [field, sent] of Object.entries(sentFields)) {
    if (Object.hasOwn(patch, field)) body[sent] = patch[field as keyof typeof sentFields];
  }
  return body as TaskBody;
}
