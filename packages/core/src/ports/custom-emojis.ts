import type { CustomEmoji } from "../domain/custom-emoji";
import type { AttachmentStorage } from "./attachments";
import type { Clock } from "./clock";
import type { LimitPorts } from "./instance";

export type CustomEmojiRepository = {
  /** The organization's emoji by name, each with its uploader's name. */
  list(workspaceId: string): Promise<CustomEmoji[]>;
  count(workspaceId: string): Promise<number>;
  findById(id: string): Promise<CustomEmoji | null>;
  /** Stores it; false, storing nothing, when the organization has one by that name already. */
  create(emoji: CustomEmoji): Promise<boolean>;
  /** Removes it and every reaction it was given. */
  delete(id: string): Promise<void>;
};

export type CustomEmojiUseCasePorts = {
  ids: { create(): string };
  clock: Clock;
  emojis: CustomEmojiRepository;
  /** The file bucket the images are kept in, as attachments are. */
  storage: AttachmentStorage;
  limits: LimitPorts;
};
