/**
 * How HTTP shows an attachment: core's PublicAttachment as the JSON clients have always read (snake_case keys, which
 * `json()` turns into camelCase on the way out, as it does for every answer). The one place that knows this shape.
 */
import type { AttachmentOwnerType, PublicAttachment } from "@projectflare/core/domain/attachment";

export type AttachmentJson = {
  id: string;
  workspace_id: string;
  project_id: string;
  object_key: string;
  filename: string;
  content_type: string;
  byte_size: number;
  attachable_type: AttachmentOwnerType;
  attachable_id: string;
  created_by_user_id: string | null;
  created_at: string;
  /** Where its content is served. */
  url: string;
  /** The Markdown that shows it in a description or a page. */
  markdown: string;
};

export function presentAttachment(attachment: PublicAttachment): AttachmentJson {
  return {
    id: attachment.id,
    workspace_id: attachment.workspaceId,
    project_id: attachment.projectId,
    object_key: attachment.objectKey,
    filename: attachment.filename,
    content_type: attachment.contentType,
    byte_size: attachment.byteSize,
    attachable_type: attachment.ownerType,
    attachable_id: attachment.ownerId,
    created_by_user_id: attachment.createdByUserId,
    created_at: attachment.createdAt,
    url: attachment.url,
    markdown: attachment.markdown,
  };
}

export function presentAttachments(attachments: PublicAttachment[]): AttachmentJson[] {
  return attachments.map(presentAttachment);
}
