import type { TaskComment, TaskDependency } from "../domain/task-collaboration";
import type { Cursor } from "./pagination";
import type { Clock } from "./clock";

export type TaskCollaborationRepository = {
  listProjectDependencies(projectId: string): Promise<TaskDependency[]>;
  listTaskDependencies(taskId: string): Promise<TaskDependency[]>;
  createDependency(dependency: TaskDependency): Promise<void>;
  /** The project a task belongs to, or null when there is no such task. */
  findTaskProjectId(taskId: string): Promise<string | null>;
  listComments(taskId: string, options: { limit: number; before?: Cursor | null }): Promise<TaskComment[]>;
  createComment(comment: TaskComment): Promise<void>;
  findComment(commentId: string): Promise<TaskComment | null>;
  updateComment(commentId: string, body: string, updatedAt: string): Promise<void>;
  /** The task's project and title, for the project's notification of a new comment; null when there is no such task. */
  findTaskNotificationTarget(taskId: string): Promise<TaskNotificationTarget | null>;
};

/** What the project's notification of a new comment names: the task's project and title. */
export type TaskNotificationTarget = { projectId: string; title: string };

export type TaskCollaborationUseCasePorts = {
  ids: {
    create(): string;
  };
  clock: Clock;
  collaboration: TaskCollaborationRepository;
};
