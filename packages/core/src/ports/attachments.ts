import type { Attachment, AttachmentOwnerType } from "../domain/attachment";
import type { LimitPorts } from "./instance";
import type { Clock } from "./clock";

/** The organization and project of what a file is attached to. */
export type AttachmentOwner = {
  workspaceId: string;
  projectId: string;
};

export type AttachmentRepository = {
  findOwner(ownerType: AttachmentOwnerType, ownerId: string): Promise<AttachmentOwner | null>;
  /** Records the attachment (the use case keeps it within the instance's limits). */
  create(attachment: Attachment): Promise<void>;
  /** Takes back a record just made: used when a limit was passed concurrently. */
  delete(id: string): Promise<void>;
  listForOwner(ownerType: AttachmentOwnerType, ownerId: string): Promise<Attachment[]>;
  findById(id: string): Promise<Attachment | null>;
};

export type AttachmentStorageObject = {
  body: ReadableStream | ArrayBuffer;
  contentType: string;
  byteSize: number;
};

export type AttachmentStorage = {
  put(key: string, object: AttachmentStorageObject): Promise<void>;
  get(key: string): Promise<AttachmentStorageObject | null>;
  /** Removes an object whose record could not be saved (for example, over a limit). */
  delete?(key: string): Promise<void>;
};

export type AttachmentUseCasePorts = {
  ids: {
    create(): string;
  };
  clock: Clock;
  attachments: AttachmentRepository;
  storage: AttachmentStorage;
  limits: LimitPorts;
};
