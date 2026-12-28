import { invalid, parseText, type Text } from "./values";

/**
 * A comment on a task, as the domain sees it: plain values, independent of how a database stores it (the
 * repositories map their rows to it) or how HTTP and MCP show it (a presenter gives today's JSON). It is marked edited
 * by `updatedAt`.
 */
export type TaskComment = {
  id: string;
  taskId: string;
  /** Null when its author's account is gone (or for a comment synced from GitHub). */
  authorUserId: string | null;
  /** Read with the comment: its author's name (null when the account is gone). */
  authorName?: string | null;
  body: string;
  createdAt: string;
  updatedAt: string;
  /** Read with the comment: the GitHub comment it mirrors (null: written here). A comment just made leaves it out. */
  externalId?: string | null;
};

/** A task that waits for another task of the same project (`dependsOnTaskId`). */
export type TaskDependency = {
  taskId: string;
  dependsOnTaskId: string;
  /** Read with the dependency: the two tasks' titles. */
  taskTitle?: string;
  dependsOnTitle?: string;
  createdAt: string;
};

/** A dependency without its titles or time: what a chart of the project's tasks, which has their titles, draws. */
export type TaskDependencyEdge = Pick<TaskDependency, "taskId" | "dependsOnTaskId">;

/** The longest comment, in characters, however it is written (the app, the API, MCP, GitHub). */
export const commentBodyLimit = 100_000;

/**
 * A comment's text as sent, however it is written: trimmed Text of at most 100,000 characters, not blank
 * (`comment_body_required`; not a string `invalid_field`).
 */
export function parseCommentBody(value: unknown, field = "body"): Text {
  if (value === undefined || value === null) invalid("comment_body_required", field);
  if (typeof value !== "string") invalid("invalid_field", field);
  const body = parseText(value.trim(), { field, max: commentBodyLimit });
  if (!body) invalid("comment_body_required", field);
  return body;
}
