import { commentReactions, quickReactionEmoji } from "@projectflare/core/domain/task-collaboration";

export { commentReactions };

/** How a reaction is shown: a quick one's emoji by its name, any other as the emoji it is. */
export function reactionEmoji(content: string): string {
  return (quickReactionEmoji as Record<string, string | undefined>)[content] ?? content;
}
