import type { Locale, Messages, WikiRevision } from "@projectflare/admin";
import { Dialog, EmptyState, Feed, FeedGroup, FeedItem } from "@projectflare/ui";
import { PencilLine } from "lucide-react";
import { formatTime } from "@/shared/format-date";
import { groupByDay } from "@/shared/group-by-day";

export function RevisionHistoryDialog(props: {
  open: boolean;
  onClose(): void;
  pageTitle: string;
  revisions: WikiRevision[];
  messages: Messages;
  locale: Locale;
}) {
  const m = props.messages.wiki;
  return (
    <Dialog
      open={props.open}
      onClose={props.onClose}
      title={`${m.revisions} · ${props.pageTitle}`}
      closeLabel={props.messages.dismiss}
    >
      {props.revisions.length ? (
        <Feed label={m.revisions}>
          {groupByDay(props.revisions, props.messages, props.locale).map((group) => (
            <FeedGroup key={group.key} label={group.label}>
              {group.items.map((revision) => (
                <FeedItem
                  key={revision.id}
                  icon={<PencilLine />}
                  title={revision.author_name || m.unknown}
                  meta={formatTime(revision.created_at, props.locale)}
                />
              ))}
            </FeedGroup>
          ))}
        </Feed>
      ) : (
        <EmptyState>{m.noRevisions}</EmptyState>
      )}
    </Dialog>
  );
}
