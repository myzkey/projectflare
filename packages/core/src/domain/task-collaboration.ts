import { customEmojiIdOf } from "./custom-emoji";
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
  /** Read with the comment: its reactions (see summarizeCommentReactions); none given is left out. */
  reactions?: CommentReactionSummary[];
};

/**
 * The quick reactions, by name, in the order they are offered and shown first: 👍 👎 😄 🎉 😕 ❤️ 🚀 👀, as GitHub names
 * them. Any other single emoji may be given too (`parseCommentReaction`); these eight are stored by name.
 */
export const commentReactions = ["+1", "-1", "laugh", "hooray", "confused", "heart", "rocket", "eyes"] as const;

type QuickReaction = (typeof commentReactions)[number];

/** How each quick reaction is shown. */
export const quickReactionEmoji: Record<QuickReaction, string> = {
  "+1": "👍",
  "-1": "👎",
  laugh: "😄",
  hooray: "🎉",
  confused: "😕",
  heart: "❤️",
  rocket: "🚀",
  eyes: "👀",
};

/**
 * A reaction as stored and sent back: a quick reaction's name, one emoji (`👋`, `👍🏽`, `🇯🇵`), or an organization's
 * emoji (`custom:<id>`, see domain/custom-emoji.ts).
 */
export type CommentReaction = string;

/** One reaction on a comment: how many people gave it, and who, in the order they reacted. */
export type CommentReactionSummary = {
  content: CommentReaction;
  count: number;
  /** `name` is null when the account has no name. */
  users: { id: string; name: string | null }[];
};

// One emoji as Unicode recommends it for general interchange (RGI): a single picture, a skin tone, a flag, a
// sequence joined into one (👨‍👩‍👧). A RegExp object, as the `v` flag is newer than the language level compiled to.
const singleEmoji = new RegExp("^\\p{RGI_Emoji}$", "v");
const variationSelector = /\uFE0F/g;

/**
 * A reaction as sent: a quick reaction by name or by its emoji (stored by name, so 👍 and `+1` are one), any other
 * single emoji, a text-style one taking its emoji form (❤ as ❤️), or an organization's emoji (`custom:<id>`).
 * Anything else, text included, is `invalid_reaction`.
 */
export function parseCommentReaction(value: unknown, field = "content"): CommentReaction {
  if (typeof value !== "string" || value.length > 64) invalid("invalid_reaction", field);
  const quick = commentReactions.find((name) => name === value);
  if (quick) return quick;
  // An organization's emoji by its id; the use case checks that it is one of the comment's organization.
  if (customEmojiIdOf(value)) return value;
  const emoji = singleEmoji.test(value) ? value : singleEmoji.test(`${value}\uFE0F`) ? `${value}\uFE0F` : null;
  if (!emoji) invalid("invalid_reaction", field);
  const bare = emoji.replace(variationSelector, "");
  return commentReactions.find((name) => quickReactionEmoji[name].replace(variationSelector, "") === bare) ?? emoji;
}

function storedReaction(content: string): CommentReaction | null {
  try {
    return parseCommentReaction(content);
  } catch {
    return null;
  }
}

/** A stored reaction: who gave which, and when. */
export type CommentReactionRecord = { commentId: string; userId: string; userName?: string | null; content: string };

/**
 * The reactions of each comment from its stored ones, given oldest first: one summary per reaction given, the quick
 * ones first in their order, then the others in the order they were first given. A stored value that is no
 * reaction is left out.
 */
export function summarizeCommentReactions(records: readonly CommentReactionRecord[]) {
  const byComment = new Map<string, Map<CommentReaction, CommentReactionSummary>>();
  for (const record of records) {
    const content = storedReaction(record.content);
    if (!content) continue;
    const reactions = byComment.get(record.commentId) ?? new Map<CommentReaction, CommentReactionSummary>();
    byComment.set(record.commentId, reactions);
    const summary = reactions.get(content) ?? { content, count: 0, users: [] };
    reactions.set(content, summary);
    summary.count++;
    summary.users.push({ id: record.userId, name: record.userName ?? null });
  }
  const rank = (content: string) => {
    const index = (commentReactions as readonly string[]).indexOf(content);
    return index === -1 ? commentReactions.length : index;
  };
  const summaries = new Map<string, CommentReactionSummary[]>();
  for (const [commentId, reactions] of byComment) {
    // A stable sort: the others keep the order they were first given in.
    summaries.set(
      commentId,
      [...reactions.values()].sort((a, b) => rank(a.content) - rank(b.content)),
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
