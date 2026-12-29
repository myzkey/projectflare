import { mentionText, typedMention } from "@projectflare/core/domain/inbox";
import { Avatar, type EditorSuggestionSource } from "@projectflare/ui";
import { useMemo, useState } from "react";
import { useAppTranslation } from "@/shared/i18n";
import { useProjectMembers } from "../api/member-queries";
import { memberNs } from "../i18n";

/** How many people a suggestion list shows. */
const mentionSuggestionLimit = 8;

const fold = (text: string) => text.normalize("NFKC").toLocaleLowerCase();

/**
 * People to mention while writing a comment on a task of `projectId`, after `@`: those who can see the project (its
 * members and the organization's admins, as core's comment notifications reach), except `excludeUserId` (the writer,
 * whom a mention never notifies). Matched on their name or the part of their email before the "@" (names starting
 * with the query first). Where a mention may be written is core's rule (`typedMention`, as `findMentions`), and
 * choosing writes the text `findMentions` reads as that person (`mentionText`), then a space.
 */
export function useMentionSuggestions(projectId: string | null, excludeUserId: string | null): EditorSuggestionSource {
  const { t } = useAppTranslation(memberNs);
  const { members } = useProjectMembers(projectId);
  const [query, setQuery] = useState<string | null>(null);

  const items = useMemo(() => {
    if (query === null) return [];
    const text = fold(query);
    return members
      .filter((member) => member.user_id !== excludeUserId)
      .map((member) => {
        const handles = [member.name ?? "", member.email.split("@")[0] ?? ""].map(fold);
        const at = Math.min(...handles.map((handle) => (handle.includes(text) ? handle.indexOf(text) : Infinity)));
        return { member, at };
      })
      .filter(({ at }) => at !== Infinity)
      .sort(
        (a, b) =>
          Number(a.at !== 0) - Number(b.at !== 0) ||
          (a.member.name ?? a.member.email).localeCompare(b.member.name ?? b.member.email),
      )
      .slice(0, mentionSuggestionLimit)
      .map(({ member }) => {
        const person = { userId: member.user_id, name: member.name, email: member.email };
        return {
          id: member.user_id,
          label: member.name || member.email,
          detail: member.email,
          leading: <Avatar name={member.name || member.email} size="sm" />,
          text: `${mentionText(person)} `,
        };
      });
  }, [query, members, excludeUserId]);

  return {
    label: t("mention.label"),
    emptyLabel: t("mention.empty"),
    items,
    match: (text) => {
      const found = typedMention(text);
      return found ? { start: found.index, query: found.query } : null;
    },
    onQueryChange: setQuery,
  };
}
