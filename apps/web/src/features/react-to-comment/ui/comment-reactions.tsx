import { type Reaction, ReactionBar } from "@projectflare/ui";
import { useQuery } from "@tanstack/react-query";
import { useDeferredValue, useMemo, useState } from "react";
import { commentNs, commentReactions, reactionEmoji, useReactToComment } from "@/entities/comment";
import type { Task, TaskComment } from "@/shared/api";
import { commonNs, useAppTranslation } from "@/shared/i18n";
import { loadEmojiCatalog, searchEmojiCatalog } from "../model/emoji-search";

/**
 * The reactions under a comment. Who may comment may react (`canReact`); the others see them only. Hovering a
 * reaction names who gave it, the viewer first as "you". The picker searches every emoji by name, in English and in
 * Japanese; the names are loaded on the first search.
 */
export function CommentReactions(props: { task: Task; comment: TaskComment; meId: string | null; canReact: boolean }) {
  const { task, comment, meId, canReact } = props;
  const { t, locale } = useAppTranslation(commentNs);
  const { t: commonT } = useAppTranslation(commonNs);
  const react = useReactToComment(task.id, task.project_id);
  const list = new Intl.ListFormat(locale, { type: "conjunction" });
  const [query, setQuery] = useState("");
  const deferredQuery = useDeferredValue(query);
  const preferJapanese = locale.startsWith("ja");
  const catalog = useQuery({
    queryKey: ["emoji-catalog", preferJapanese],
    queryFn: () => loadEmojiCatalog(preferJapanese),
    enabled: canReact && Boolean(query.trim()),
    staleTime: Number.POSITIVE_INFINITY,
    gcTime: Number.POSITIVE_INFINITY,
  });
  const results = useMemo(
    () => (catalog.data ? searchEmojiCatalog(catalog.data, deferredQuery) : []),
    [catalog.data, deferredQuery],
  );

  const reactions: Reaction[] = (comment.reactions ?? []).map((reaction) => {
    const mine = Boolean(meId) && reaction.users.some((user) => user.id === meId);
    const others = reaction.users.filter((user) => user.id !== meId).map((user) => user.name || commonT("unknown"));
    const emoji = reactionEmoji(reaction.content);
    const names = list.format(mine ? [t("you"), ...others] : others);
    return { key: reaction.content, emoji, count: reaction.count, mine, label: t("reactedBy", { names, emoji }) };
  });
  const choices = commentReactions.map((content) => ({
    key: content,
    emoji: reactionEmoji(content),
    label: t(`reaction.${content}`),
  }));

  const status = catalog.isError
    ? t("emojiSearchFailed")
    : !catalog.data
      ? t("emojiLoading")
      : results.length
        ? undefined
        : t("noEmojiFound");

  return (
    <ReactionBar
      label={t("reactions")}
      reactions={reactions}
      choices={canReact ? choices : undefined}
      addLabel={t("addReaction")}
      busy={react.isPending}
      search={
        canReact
          ? {
              label: t("searchEmoji"),
              query,
              onQueryChange: setQuery,
              results: results.map((emoji) => ({ key: emoji.content, emoji: emoji.emoji, label: emoji.label })),
              status,
            }
          : undefined
      }
      onToggle={canReact ? (content, give) => react.mutate({ commentId: comment.id, content, give }) : undefined}
    />
  );
}
