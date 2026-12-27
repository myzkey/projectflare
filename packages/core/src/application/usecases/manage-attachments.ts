import {
  type Attachment,
  type AttachmentOwnerType,
  attachmentFilename,
  attachmentObjectKey,
  checkAttachment,
  type PublicAttachment,
  publicAttachment,
} from "../../domain/attachment";
import { ApplicationError } from "../../domain/errors";
import type { AttachmentUseCasePorts } from "../../ports/attachments";
import { limitPolicy } from "./limit-policy";

export async function uploadAttachmentUseCase(
  input: {
    ownerType: AttachmentOwnerType;
    ownerId: string;
    filename: string;
    /** What the uploader says it is; what is stored is the type its content has. */
    contentType: string;
    body: ArrayBuffer;
    createdByUserId: string | null;
  },
  ports: AttachmentUseCasePorts,
): Promise<PublicAttachment> {
  const contentType = checkAttachment(input.contentType, new Uint8Array(input.body));
  const byteSize = input.body.byteLength;
  const owner = await ports.attachments.findOwner(input.ownerType, input.ownerId);
  if (!owner) throw new ApplicationError("attachment_owner_not_found", 404);
  // Cut to its limit rather than refused: the uploader did not choose a long name to be told so.
  const filename = attachmentFilename(input.filename);

  const id = ports.ids.create();
  const objectKey = attachmentObjectKey({
    workspaceId: owner.workspace_id,
    projectId: owner.project_id,
    ownerType: input.ownerType,
    ownerId: input.ownerId,
    attachmentId: id,
    filename,
  });
  const attachment: Attachment = {
    id,
    workspace_id: owner.workspace_id,
    project_id: owner.project_id,
    object_key: objectKey,
    filename,
    content_type: contentType,
    byte_size: byteSize,
    attachable_type: input.ownerType,
    attachable_id: input.ownerId,
    created_by_user_id: input.createdByUserId,
    created_at: ports.clock.now(),
  };

  const limits = limitPolicy(ports.limits);
  // One file larger than the instance takes is refused before anything is stored.
  await limits.checkAttachmentSize(byteSize);
  await ports.storage.put(objectKey, {
    body: input.body,
    contentType,
    byteSize,
  });
  try {
    // Within the instance's storage limit (docs/limits.md); undone if concurrent uploads passed together.
    await limits.withinInstanceLimit("maxStorageBytes", byteSize, {
      write: () => ports.attachments.create(attachment),
      undo: () => ports.attachments.delete(attachment.id),
    });
  } catch (error) {
    // Not recorded (a limit, a lost database): the stored file would be reachable by nobody, so it goes.
    await ports.storage.delete?.(objectKey).catch(() => undefined);
    throw error;
  }
  return publicAttachment(attachment);
}

export async function listAttachmentsUseCase(
  input: { ownerType: AttachmentOwnerType; ownerId: string },
  ports: AttachmentUseCasePorts,
): Promise<PublicAttachment[]> {
  const attachments = await ports.attachments.listForOwner(input.ownerType, input.ownerId);
  return attachments.map(publicAttachment);
}

export async function getAttachmentContentUseCase(
  id: string,
  ports: AttachmentUseCasePorts,
): Promise<{ attachment: Attachment; body: ReadableStream | ArrayBuffer; contentType: string; byteSize: number }> {
  const attachment = await ports.attachments.findById(id);
  if (!attachment) throw new ApplicationError("attachment_not_found", 404);
  const object = await ports.storage.get(attachment.object_key);
  if (!object) throw new ApplicationError("attachment_content_not_found", 404);
  return {
    attachment,
    body: object.body,
    contentType: object.contentType || attachment.content_type,
    byteSize: object.byteSize || attachment.byte_size,
  };
}
