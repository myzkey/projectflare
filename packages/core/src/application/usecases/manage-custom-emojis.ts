import { isWorkspaceAdmin } from "../../domain/access";
import {
  checkCustomEmojiImage,
  type CustomEmoji,
  customEmojiLimits,
  customEmojiObjectKey,
  parseCustomEmojiName,
} from "../../domain/custom-emoji";
import { ApplicationError } from "../../domain/errors";
import type { AttachmentStorageObject } from "../../ports/attachments";
import type { CustomEmojiUseCasePorts } from "../../ports/custom-emojis";
import type { Actor } from "./access-policy";
import { limitPolicy } from "./limit-policy";

/** The organization's emoji, by name. */
export async function listCustomEmojisUseCase(workspaceId: string, ports: CustomEmojiUseCasePorts) {
  return ports.emojis.list(workspaceId);
}

/**
 * Adds an emoji to the organization: a name it has none by (`custom_emoji_name_taken`, 409), an image of at most
 * 256 KB, up to 500 an organization (`custom_emoji_limit_reached`, 409), within the instance's storage.
 */
export async function createCustomEmojiUseCase(
  input: { workspaceId: string; name?: unknown; body: ArrayBuffer; createdByUserId: string },
  ports: CustomEmojiUseCasePorts,
): Promise<CustomEmoji> {
  const name = parseCustomEmojiName(input.name);
  const contentType = checkCustomEmojiImage(new Uint8Array(input.body));
  if ((await ports.emojis.count(input.workspaceId)) >= customEmojiLimits.perWorkspace) {
    throw new ApplicationError("custom_emoji_limit_reached", 409, { limit: customEmojiLimits.perWorkspace });
  }
  if ((await ports.emojis.list(input.workspaceId)).some((emoji) => emoji.name === name)) {
    throw new ApplicationError("custom_emoji_name_taken", 409, { field: "name" });
  }
  const id = ports.ids.create();
  const emoji: CustomEmoji = {
    id,
    workspaceId: input.workspaceId,
    name,
    objectKey: customEmojiObjectKey(input.workspaceId, id),
    contentType,
    byteSize: input.body.byteLength,
    createdByUserId: input.createdByUserId,
    createdAt: ports.clock.now(),
  };
  const limits = limitPolicy(ports.limits);
  await limits.checkAttachmentSize(emoji.byteSize);
  await ports.storage.put(emoji.objectKey, { body: input.body, contentType, byteSize: emoji.byteSize });
  try {
    let created = false;
    await limits.withinInstanceLimit("maxStorageBytes", emoji.byteSize, {
      write: async () => {
        created = await ports.emojis.create(emoji);
      },
      undo: () => ports.emojis.delete(emoji.id),
    });
    // Someone took the name meanwhile.
    if (!created) throw new ApplicationError("custom_emoji_name_taken", 409, { field: "name" });
  } catch (error) {
    await ports.storage.delete?.(emoji.objectKey).catch(() => undefined);
    throw error;
  }
  // As listed, with its uploader's name, so the list it is added to shows who added it.
  return (await ports.emojis.findById(emoji.id)) ?? emoji;
}

/** The organization's emoji, or 404 for one of another organization or none. */
async function emojiOf(workspaceId: string, emojiId: string, ports: CustomEmojiUseCasePorts) {
  const emoji = await ports.emojis.findById(emojiId);
  if (!emoji || emoji.workspaceId !== workspaceId) throw new ApplicationError("custom_emoji_not_found", 404);
  return emoji;
}

/** Deletes an emoji and the reactions it was given: its uploader may, and the organization's admins. */
export async function deleteCustomEmojiUseCase(
  input: { workspaceId: string; emojiId: string; actor: Actor<"user" | "workspaceRole"> },
  ports: CustomEmojiUseCasePorts,
): Promise<CustomEmoji> {
  const emoji = await emojiOf(input.workspaceId, input.emojiId, ports);
  const mine = emoji.createdByUserId !== null && emoji.createdByUserId === input.actor.user.id;
  if (!mine && !isWorkspaceAdmin(await input.actor.workspaceRole(input.workspaceId))) {
    throw new ApplicationError("custom_emoji_not_yours", 403);
  }
  await ports.emojis.delete(emoji.id);
  // The record is gone, so nobody can reach the image any more: a failure to remove it only leaves bytes behind.
  await ports.storage.delete?.(emoji.objectKey).catch(() => undefined);
  return emoji;
}

/** An emoji's image, as stored. */
export async function getCustomEmojiImageUseCase(
  input: { workspaceId: string; emojiId: string },
  ports: CustomEmojiUseCasePorts,
): Promise<{ emoji: CustomEmoji; image: AttachmentStorageObject }> {
  const emoji = await emojiOf(input.workspaceId, input.emojiId, ports);
  const image = await ports.storage.get(emoji.objectKey);
  if (!image) throw new ApplicationError("custom_emoji_not_found", 404);
  return { emoji, image };
}
