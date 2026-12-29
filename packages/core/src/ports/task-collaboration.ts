import type { CommentReaction, TaskComment, TaskDependency, TaskDependencyEdge } from "../domain/task-collaboration";
import type { CustomEmojiRepository } from "./custom-emojis";
import type { Cursor } from "./pagination";
import type { Clock } from "./clock";

export type TaskCollaborationRepository = {
  listProjectDependencies(projectId: string): Promise<TaskDependency[]>;
  /** The project's dependencies as `listProjectDependencies` orders them, without the tasks' titles. */
  listProjectDependencyEdges(projectId: string): Promise<TaskDependencyEdge[]>;
  listTaskDependencies(taskId: string): Promise<TaskDependency[]>;
  /** The dependencies the task is on either side of: those it waits for and those waiting for it. */
  listDependenciesAround(taskId: string): Promise<TaskDependency[]>;
  /**
   * The version of the project's dependencies: raised by every dependency written with `guard`. Read it before the
   * list the use case checks a new dependency against.
   */
  dependencyVersion(projectId: string): Promise<number>;
  /**
   * Stores the dependency (nothing when it exists already). With `guard`, only if the project's dependencies are still
   * at `guard.version` (raising it in the same atomic step): false, storing nothing, when another dependency was
   * written since, so the use case's checks (no loop, `maxDependenciesPerProject`) were made against a stale list.
   */
  createDependency(dependency: TaskDependency, guard?: { projectId: string; version: number }): Promise<boolean>;
  /** The project a task belongs to, or null when there is no such task. */
  findTaskProjectId(taskId: string): Promise<string | null>;
  /** Newest first, each with its `reactions`. */
  listComments(taskId: string, options: { limit: number; before?: Cursor | null }): Promise<TaskComment[]>;
  createComment(comment: TaskComment): Promise<void>;
  /** With its `reactions`. */
  findComment(commentId: string): Promise<TaskComment | null>;
  /** Stores the user's reaction to the comment; nothing when they gave it already. */
  addCommentReaction(reaction: {
    commentId: string;
    userId: string;
    content: CommentReaction;
    /** The organization's emoji the reaction gives, if it gives one. */
    customEmojiId: string | null;
    createdAt: string;
  }): Promise<void>;
  /** Removes the user's reaction from the comment; nothing when there is none. */
  removeCommentReaction(reaction: { commentId: string; userId: string; content: CommentReaction }): Promise<void>;
  updateComment(commentId: string, body: string, updatedAt: string): Promise<void>;
  /** The organization a task's project belongs to; null when there is no such task. */
  findTaskWorkspaceId(taskId: string): Promise<string | null>;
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
  /** The organizations' emoji a reaction may give. */
  customEmojis: Pick<CustomEmojiRepository, "findById">;
};
