import { type Reaction, ReactionBar } from "@projectflare/ui";
import { commentNs, commentReactions, isCommentReaction, reactionEmoji, useReactToComment } from "@/entities/comment";
import type { Task, TaskComment } from "@/shared/api";
import { commonNs, useAppTranslation } from "@/shared/i18n";

/**
 * The reactions under a comment. Who may comment may react (`canReact`); the others see them only. Hovering a
 * reaction names who gave it, the viewer first as "you".
 */
export function CommentReactions(props: { task: Task; comment: TaskComment; meId: string | null; canReact: boolean }) {
  const { task, comment, meId, canReact } = props;
  const { t, locale } = useAppTranslation(commentNs);
  const { t: commonT } = useAppTranslation(commonNs);
  const react = useReactToComment(task.id, task.project_id);
  const list = new Intl.ListFormat(locale, { type: "conjunction" });

  const reactions: Reaction[] = (comment.reactions ?? []).flatMap((reaction) => {
    if (!isCommentReaction(reaction.content)) return [];
    const mine = Boolean(meId) && reaction.users.some((user) => user.id === meId);
    const others = reaction.users.filter((user) => user.id !== meId).map((user) => user.name || commonT("unknown"));
    const emoji = reactionEmoji[reaction.content];
    const names = list.format(mine ? [t("you"), ...others] : others);
    return [{ key: reaction.content, emoji, count: reaction.count, mine, label: t("reactedBy", { names, emoji }) }];
  });
  const choices = commentReactions.map((content) => ({
    key: content,
    emoji: reactionEmoji[content],
    label: t(`reaction.${content}`),
  }));

  return (
    <ReactionBar
      label={t("reactions")}
      reactions={reactions}
      choices={canReact ? choices : undefined}
      addLabel={t("addReaction")}
      busy={react.isPending}
      onToggle={canReact ? (content, give) => react.mutate({ commentId: comment.id, content, give }) : undefined}
    />
  );
}
