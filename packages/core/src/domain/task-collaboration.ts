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
  /** Read with the comment: its reactions, in the order of `commentReactions`; none given is left out. */
  reactions?: CommentReactionSummary[];
};

/**
 * The reactions a comment can get, by name, in the order they are offered and shown: 👍 👎 😄 🎉 😕 ❤️ 🚀 👀, as
 * GitHub names them. A fixed set, so every client shows the same ones and no text is stored as a reaction.
 */
export const commentReactions = ["+1", "-1", "laugh", "hooray", "confused", "heart", "rocket", "eyes"] as const;

export type CommentReaction = (typeof commentReactions)[number];

/** One reaction on a comment: how many people gave it, and who, in the order they reacted. */
export type CommentReactionSummary = {
  content: CommentReaction;
  count: number;
  /** `name` is null when the account has no name. */
  users: { id: string; name: string | null }[];
};

/** A reaction as sent: one of `commentReactions` (`invalid_reaction` otherwise). */
export function parseCommentReaction(value: unknown, field = "content"): CommentReaction {
  const found = commentReactions.find((reaction) => reaction === value);
  if (!found) invalid("invalid_reaction", field);
  return found;
}

/** A stored reaction: who gave which, and when. */
export type CommentReactionRecord = { commentId: string; userId: string; userName?: string | null; content: string };

/**
 * The reactions of each comment from its stored ones, given oldest first: one summary per reaction given, in the
 * order of `commentReactions`. A stored value outside the set is left out.
 */
export function summarizeCommentReactions(records: readonly CommentReactionRecord[]) {
  const byComment = new Map<string, Map<CommentReaction, CommentReactionSummary>>();
  for (const record of records) {
    const content = commentReactions.find((reaction) => reaction === record.content);
    if (!content) continue;
    const reactions = byComment.get(record.commentId) ?? new Map<CommentReaction, CommentReactionSummary>();
    byComment.set(record.commentId, reactions);
    const summary = reactions.get(content) ?? { content, count: 0, users: [] };
    reactions.set(content, summary);
    summary.count++;
    summary.users.push({ id: record.userId, name: record.userName ?? null });
  }
  const summaries = new Map<string, CommentReactionSummary[]>();
  for (const [commentId, reactions] of byComment) {
    summaries.set(
      commentId,
      commentReactions.flatMap((content) => reactions.get(content) ?? []),
    );
  }
  return summaries;
}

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
