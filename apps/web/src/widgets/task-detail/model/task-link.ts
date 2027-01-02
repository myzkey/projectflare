import type { Task } from "@/shared/api";
import { routePath } from "@/shared/routing";

/** The address of the task's own page. */
export const taskLink = (task: Task) =>
  new URL(routePath({ view: "task", projectId: task.project_id, taskId: task.id }), window.location.origin).href;
