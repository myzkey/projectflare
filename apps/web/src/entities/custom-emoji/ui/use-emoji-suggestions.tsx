import { typedEmojiShortcode } from "@projectflare/core/domain/custom-emoji";
import { EmojiImage, type EditorSuggestionSource } from "@projectflare/ui";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { useAppTranslation } from "@/shared/i18n";
import { loadEmojiCatalog, searchEmojiCatalog } from "@/shared/lib";
import { useCustomEmojis } from "../api/custom-emoji-queries";
import { emojiNs } from "../i18n";
import { customEmojiLabel } from "../model/custom-emoji";

/** How many suggestions the list shows: the organization's emoji first, then others. */
const suggestionLimit = 8;

/**
 * Emoji to suggest while writing Markdown, after `:` and a letter (`:sh`), as Slack does: the organization's own whose
 * names hold what is typed (those starting with it first), then other emoji found by name (the catalog the reaction
 * picker searches, loaded on the first query). Choosing an organization's emoji writes its name (`:ship-it:`), which
 * the text shows as its image; another emoji is written as itself. Where a name may be written is core's rule
 * (`typedEmojiShortcode`, as `findEmojiShortcodes`).
 */
export function useEmojiSuggestions(workspaceId: string | null): EditorSuggestionSource {
  const { t, locale } = useAppTranslation(emojiNs);
  const { emojis } = useCustomEmojis(workspaceId);
  const [query, setQuery] = useState<string | null>(null);
  const preferJapanese = locale.startsWith("ja");
  const catalog = useQuery({
    queryKey: ["emoji-catalog", preferJapanese],
    queryFn: () => loadEmojiCatalog(preferJapanese),
    enabled: Boolean(query),
    staleTime: Number.POSITIVE_INFINITY,
    gcTime: Number.POSITIVE_INFINITY,
  });

  const own = query
    ? emojis
        .filter((emoji) => emoji.name.includes(query))
        .sort((a, b) => Number(!a.name.startsWith(query)) - Number(!b.name.startsWith(query)))
        .slice(0, suggestionLimit)
        .map((emoji) => ({
          id: emoji.id,
          label: customEmojiLabel(emoji.name),
          leading: <EmojiImage src={emoji.image_url} />,
          text: `${customEmojiLabel(emoji.name)} `,
        }))
    : [];
  const others =
    query && catalog.data
      ? searchEmojiCatalog(catalog.data, query, suggestionLimit - own.length).map((emoji) => ({
          id: `emoji:${emoji.emoji}`,
          label: emoji.label,
          leading: <span aria-hidden>{emoji.emoji}</span>,
          text: `${emoji.emoji} `,
        }))
      : [];

  return {
    label: t("suggestions.label"),
    emptyLabel: t("suggestions.empty"),
    pendingLabel: t("suggestions.loading"),
    pending: Boolean(query) && catalog.isPending,
    items: [...own, ...others],
    match: (text) => {
      const typed = typedEmojiShortcode(text);
      return typed ? { start: typed.index, query: text.slice(typed.index) } : null;
    },
    onQueryChange: (typed) => setQuery(typed === null ? null : (typedEmojiShortcode(typed)?.query ?? null)),
  };
}
