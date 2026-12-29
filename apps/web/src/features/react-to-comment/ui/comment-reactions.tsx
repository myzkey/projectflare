import { type Reaction, ReactionBar } from "@projectflare/ui";
import { useQuery } from "@tanstack/react-query";
import { useDeferredValue, useMemo, useState } from "react";
import { commentNs, commentReactions, reactionEmoji, useReactToComment } from "@/entities/comment";
import { customEmojiLabel, useCustomEmojis } from "@/entities/custom-emoji";
import { useSession } from "@/entities/project";
import type { Task, TaskComment } from "@/shared/api";
import { commonNs, useAppTranslation } from "@/shared/i18n";
import { loadEmojiCatalog, searchEmojiCatalog } from "../model/emoji-search";

/**
 * The reactions under a comment. Who may comment may react (`canReact`); the others see them only. Hovering a
 * reaction names who gave it, the viewer first as "you". The picker searches every emoji by name, in English and in
 * Japanese; the names are loaded on the first search. The organization's own emoji (stamps) come after the quick set,
 * and first among what a search finds by name.
 */
export function CommentReactions(props: { task: Task; comment: TaskComment; meId: string | null; canReact: boolean }) {
  const { task, comment, meId, canReact } = props;
  const { t, locale } = useAppTranslation(commentNs);
  const { t: commonT } = useAppTranslation(commonNs);
  const react = useReactToComment(task.id, task.project_id);
  const { workspace } = useSession();
  const { emojis: stamps } = useCustomEmojis(workspace?.id ?? null);
  const stampsByReaction = useMemo(() => new Map(stamps.map((stamp) => [stamp.reaction, stamp])), [stamps]);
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

  const reactions: Reaction[] = (comment.reactions ?? []).flatMap((reaction) => {
    const stamp = stampsByReaction.get(reaction.content);
    const isStamp = reaction.content.startsWith("custom:");
    // A stamp deleted meanwhile took its reactions with it; until the list is there, one is not shown.
    if (isStamp && !stamp) return [];
    const mine = Boolean(meId) && reaction.users.some((user) => user.id === meId);
    const others = reaction.users.filter((user) => user.id !== meId).map((user) => user.name || commonT("unknown"));
    const emoji = stamp ? customEmojiLabel(stamp.name) : reactionEmoji(reaction.content);
    const names = list.format(mine ? [t("you"), ...others] : others);
    const label = t("reactedBy", { names, emoji });
    return [{ key: reaction.content, emoji, imageUrl: stamp?.image_url, count: reaction.count, mine, label }];
  });
  const stampChoices = stamps.map((stamp) => ({
    key: stamp.reaction,
    emoji: customEmojiLabel(stamp.name),
    label: customEmojiLabel(stamp.name),
    imageUrl: stamp.image_url,
  }));
  const choices = [
    ...commentReactions.map((content) => ({
      key: content,
      emoji: reactionEmoji(content),
      label: t(`reaction.${content}`),
    })),
    ...stampChoices,
  ];
  const stampQuery = deferredQuery.trim().replace(/^:|:$/g, "").toLowerCase();
  const stampResults = stampQuery ? stampChoices.filter((choice) => choice.label.includes(stampQuery)) : [];

  const status =
    stampResults.length || results.length
      ? undefined
      : catalog.isError
        ? t("emojiSearchFailed")
        : !catalog.data
          ? t("emojiLoading")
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
              results: [
                ...stampResults,
                ...results.map((emoji) => ({ key: emoji.content, emoji: emoji.emoji, label: emoji.label })),
              ],
              status,
            }
          : undefined
      }
      onToggle={canReact ? (content, give) => react.mutate({ commentId: comment.id, content, give }) : undefined}
    />
  );
}
