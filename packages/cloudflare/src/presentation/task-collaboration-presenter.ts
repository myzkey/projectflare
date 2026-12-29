/**
 * How HTTP and MCP show a task's comments and dependencies: core's TaskComment and TaskDependency entities as the JSON
 * clients have always read (snake_case keys). The one place that knows this shape. MCP sends these keys as they are;
 * HTTP's `json()` turns every key into camelCase on the way out, as it does for every answer.
 */
import type { TaskComment, TaskDependency, TaskDependencyEdge } from "@projectflare/core/domain/task-collaboration";
import type { TaskTimelineItem } from "@projectflare/core/domain/task-timeline";
import { presentTaskEvent } from "./task-history-presenter";

/** A comment as JSON. A field the comment does not carry (undefined: not read with it) is left out, as before. */
export type TaskCommentJson = {
  id: string;
  task_id: string;
  author_user_id: string | null;
  author_name?: string | null;
  body: string;
  created_at: string;
  updated_at: string;
  external_id?: string | null;
  /** Each reaction given, in the order of core's `commentReactions`, with who gave it. Left out when not read. */
  reactions?: CommentReactionJson[];
};

type CommentReactionJson = { content: string; count: number; users: { id: string; name: string | null }[] };

/** A dependency as JSON; the titles are there when it was read with them. */
export type TaskDependencyJson = {
  task_id: string;
  depends_on_task_id: string;
  task_title?: string;
  depends_on_title?: string;
  created_at: string;
};

/** Only the keys whose value is defined: a field the entity does not carry is not in the JSON. */
function defined<T extends Record<string, unknown>>(value: T): T {
  return Object.fromEntries(Object.entries(value).filter(([, field]) => field !== undefined)) as T;
}

export function presentTaskComment(comment: TaskComment): TaskCommentJson {
  return defined({
    id: comment.id,
    task_id: comment.taskId,
    author_user_id: comment.authorUserId,
    author_name: comment.authorName,
    body: comment.body,
    created_at: comment.createdAt,
    updated_at: comment.updatedAt,
    external_id: comment.externalId,
    reactions: comment.reactions?.map((reaction): CommentReactionJson => ({
      content: reaction.content,
      count: reaction.count,
      users: reaction.users.map((user) => ({ id: user.id, name: user.name })),
    })),
  });
}

export function presentTaskComments(comments: TaskComment[]): TaskCommentJson[] {
  return comments.map(presentTaskComment);
}

export function presentTaskDependency(dependency: TaskDependency): TaskDependencyJson {
  return defined({
    task_id: dependency.taskId,
    depends_on_task_id: dependency.dependsOnTaskId,
    task_title: dependency.taskTitle,
    depends_on_title: dependency.dependsOnTitle,
    created_at: dependency.createdAt,
  });
}

export function presentTaskDependencies(dependencies: TaskDependency[]): TaskDependencyJson[] {
  return dependencies.map(presentTaskDependency);
}

/** A dependency without titles or time (`?fields=edges`). */
export type TaskDependencyEdgeJson = { task_id: string; depends_on_task_id: string };

export function presentTaskDependencyEdges(edges: TaskDependencyEdge[]): TaskDependencyEdgeJson[] {
  return edges.map((edge) => ({ task_id: edge.taskId, depends_on_task_id: edge.dependsOnTaskId }));
}

/** A task's timeline: its comments and its recorded changes as JSON. */
export function presentTaskTimeline(items: TaskTimelineItem[]) {
  return items.map((item) =>
    item.kind === "comment"
      ? { ...item, comment: presentTaskComment(item.comment) }
      : { ...item, event: presentTaskEvent(item.event) },
  );
}
