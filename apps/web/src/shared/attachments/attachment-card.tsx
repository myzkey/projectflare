import type { Attachment } from "@projectflare/admin";
import { Button, insertMarkdownSnippet, MediaCard } from "@projectflare/ui";
import { Copy, Plus } from "lucide-react";

export function AttachmentCard(props: {
  attachment: Attachment;
  showMarkdown?: boolean;
  copyLabel?: string;
  insertTarget?: string;
  insertLabel?: string;
}) {
  const target = props.insertTarget;
  const attachment = props.attachment;
  const hasActions = props.showMarkdown || target;

  return (
    <MediaCard
      src={attachment.url}
      kind={attachment.content_type.startsWith("video/") ? "video" : "image"}
      title={attachment.filename}
      meta={`${Math.ceil(attachment.byte_size / 1024)} KB`}
      actions={
        hasActions && (
          <>
            {props.showMarkdown && (
              <Button
                size="sm"
                variant="secondary"
                icon={<Copy />}
                title={attachment.markdown}
                onClick={() => void navigator.clipboard?.writeText(attachment.markdown)}
              >
                {props.copyLabel}
              </Button>
            )}
            {target && (
              <Button
                size="sm"
                variant="secondary"
                icon={<Plus />}
                onClick={() => insertMarkdownSnippet(target, attachment.markdown)}
              >
                {props.insertLabel}
              </Button>
            )}
          </>
        )
      }
    />
  );
}
