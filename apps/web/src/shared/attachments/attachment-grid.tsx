import type { Attachment } from "@projectflare/admin";
import { CardGrid, EmptyState } from "@projectflare/ui";
import { AttachmentCard } from "./attachment-card";

export function AttachmentGrid(props: {
  attachments: Attachment[];
  showMarkdown?: boolean;
  copyLabel?: string;
  emptyLabel: string;
  insertTarget?: string;
  insertLabel?: string;
}) {
  if (!props.attachments.length) return <EmptyState>{props.emptyLabel}</EmptyState>;

  return (
    <CardGrid size="sm">
      {props.attachments.map((attachment) => (
        <AttachmentCard
          key={attachment.id}
          attachment={attachment}
          showMarkdown={props.showMarkdown}
          copyLabel={props.copyLabel}
          insertTarget={props.insertTarget}
          insertLabel={props.insertLabel}
        />
      ))}
    </CardGrid>
  );
}
