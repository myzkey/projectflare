import { Dialog, EmptyState, Feed, FeedGroup, FeedItem } from "@projectflare/ui";
import { PencilLine } from "lucide-react";
import { wikiNs } from "@/entities/wiki-page";
import type { WikiRevision } from "@/shared/api";
import { commonNs, useAppTranslation } from "@/shared/i18n";
import { formatTime, groupByDay } from "@/shared/lib";

export function RevisionHistoryDialog(props: {
  open: boolean;
  onClose(): void;
  pageTitle: string;
  revisions: WikiRevision[];
}) {
  const { t, locale } = useAppTranslation(wikiNs);
  const { t: commonT } = useAppTranslation(commonNs);
  return (
    <Dialog
      open={props.open}
      onClose={props.onClose}
      title={`${t("revisions")} · ${props.pageTitle}`}
      closeLabel={commonT("dismiss")}
    >
      {props.revisions.length ? (
        <Feed label={t("revisions")}>
          {groupByDay(props.revisions, { today: commonT("today"), yesterday: commonT("yesterday") }, locale).map(
            (group) => (
              <FeedGroup key={group.key} label={group.label}>
                {group.items.map((revision) => (
                  <FeedItem
                    key={revision.id}
                    icon={<PencilLine />}
                    title={revision.author_name || commonT("unknown")}
                    meta={formatTime(revision.created_at, locale)}
                  />
                ))}
              </FeedGroup>
            ),
          )}
        </Feed>
      ) : (
        <EmptyState>{t("noRevisions")}</EmptyState>
      )}
    </Dialog>
  );
}
