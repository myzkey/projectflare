import { type CommentReaction, commentReactions } from "@projectflare/core/domain/task-collaboration";

/** How each reaction of core's fixed set is shown, in the set's order. */
export const reactionEmoji: Record<CommentReaction, string> = {
  "+1": "👍",
  "-1": "👎",
  laugh: "😄",
  hooray: "🎉",
  confused: "😕",
  heart: "❤️",
  rocket: "🚀",
  eyes: "👀",
};

export { commentReactions };

/** Whether the server's reaction is one this app knows (a newer server may know more). */
export function isCommentReaction(value: string): value is CommentReaction {
  return (commentReactions as readonly string[]).includes(value);
}
