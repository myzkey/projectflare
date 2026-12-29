/**
 * How HTTP shows an organization's emoji: core's CustomEmoji as JSON (snake_case here, camelCase on the way out), with
 * where its image is. Not where it is kept: the bucket's key stays on the server.
 */
import type { CustomEmoji } from "@projectflare/core/domain/custom-emoji";
import { customEmojiReaction } from "@projectflare/core/domain/custom-emoji";

export type CustomEmojiJson = {
  id: string;
  workspace_id: string;
  name: string;
  /** What a reaction with it is sent and read as: `custom:<id>`. */
  reaction: string;
  image_url: string;
  content_type: string;
  byte_size: number;
  created_by_user_id: string | null;
  created_by_name: string | null;
  created_at: string;
};

export function presentCustomEmoji(emoji: CustomEmoji): CustomEmojiJson {
  return {
    id: emoji.id,
    workspace_id: emoji.workspaceId,
    name: emoji.name,
    reaction: customEmojiReaction(emoji.id),
    image_url: `/api/workspaces/${encodeURIComponent(emoji.workspaceId)}/custom-emojis/${encodeURIComponent(emoji.id)}/image`,
    content_type: emoji.contentType,
    byte_size: emoji.byteSize,
    created_by_user_id: emoji.createdByUserId,
    created_by_name: emoji.createdByName ?? null,
    created_at: emoji.createdAt,
  };
}
