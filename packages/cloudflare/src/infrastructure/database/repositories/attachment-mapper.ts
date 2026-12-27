/**
 * An attachment's row and core's Attachment entity, both ways, for D1 and PostgreSQL alike (the same columns): the
 * one place that knows `attachments`' columns (snake_case, its size a number PostgreSQL may give as text).
 */
import type { Attachment, AttachmentOwnerType } from "@projectflare/core/domain/attachment";
import type { AttachmentOwner } from "@projectflare/core/ports/attachments";
import type { Insertable } from "kysely";
import type { Database } from "../database";

type AttachmentColumns = Database["attachments"];

/** An attachment as a read gives it (every column). */
export type AttachmentRow = {
  id: string;
  workspace_id: string;
  project_id: string;
  object_key: string;
  filename: string;
  content_type: string | null;
  byte_size: number | string | null;
  attachable_type: string;
  attachable_id: string;
  created_by_user_id: string | null;
  created_at: string;
};

export function attachmentFromRow(row: AttachmentRow): Attachment {
  return {
    id: row.id,
    workspaceId: row.workspace_id,
    projectId: row.project_id,
    objectKey: row.object_key,
    filename: row.filename,
    // Written by every upload since attachments were added (the columns allow null only for their first rows):
    // read back as they are.
    contentType: row.content_type as string,
    byteSize: (row.byte_size === null ? null : Number(row.byte_size)) as number,
    // Checked when it was written (a CHECK mirrors core's owner types).
    ownerType: row.attachable_type as AttachmentOwnerType,
    ownerId: row.attachable_id,
    createdByUserId: row.created_by_user_id,
    createdAt: row.created_at,
  };
}

export function attachmentToRow(attachment: Attachment): Insertable<AttachmentColumns> {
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
  };
}

/** The organization and project of a task or page, as `findOwner` reads them. */
export function attachmentOwnerFromRow(row: { workspace_id: string; project_id: string }): AttachmentOwner {
  return { workspaceId: row.workspace_id, projectId: row.project_id };
}
