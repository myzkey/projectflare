import {
  createCustomEmojiUseCase,
  deleteCustomEmojiUseCase,
  getCustomEmojiImageUseCase,
  listCustomEmojisUseCase,
} from "@projectflare/core/application/usecases/manage-custom-emojis";
import { ApplicationError } from "@projectflare/core/domain/errors";
import { createCustomEmojiUseCasePorts } from "../../infrastructure/adapters";
import { presentCustomEmoji } from "../custom-emoji-presenter";
import type { RouteHandlers } from "./api-route";
import { bodyCutOff } from "./request-limits";
import { json } from "./responses";

/**
 * An organization's own emoji (stamps):
 *   GET    /api/workspaces/:id/custom-emojis                    [{ id, name, reaction, imageUrl, ... }] by name
 *   POST   /api/workspaces/:id/custom-emojis                    multipart: name, file (PNG, GIF, WebP or JPEG)
 *   DELETE /api/workspaces/:id/custom-emojis/:emojiId           its uploader or an admin; its reactions go too
 *   GET    /api/workspaces/:id/custom-emojis/:emojiId/image     the image, kept by the browser (an id never changes)
 */
export const customEmojiRoutes = {
  "GET /api/workspaces/:workspaceId/custom-emojis": async ({ env, params }) =>
    json(
      (await listCustomEmojisUseCase(params.workspaceId, createCustomEmojiUseCasePorts(env))).map(presentCustomEmoji),
    ),
  "POST /api/workspaces/:workspaceId/custom-emojis": async ({ request, env, access, params }) => {
    // A body that is not multipart form data (or is cut off) is the caller's mistake: 400 (413 past the limit).
    const form = await request.formData().catch(() => {
      throw bodyCutOff(request) ?? new ApplicationError("invalid_form_data", 400);
    });
    const file = form.get("file");
    if (!(file instanceof File)) throw new ApplicationError("custom_emoji_image_required", 400, { field: "file" });
    const emoji = await createCustomEmojiUseCase(
      {
        workspaceId: params.workspaceId,
        name: form.get("name"),
        body: await file.arrayBuffer(),
        createdByUserId: access.user.id,
      },
      createCustomEmojiUseCasePorts(env),
    );
    return json(presentCustomEmoji(emoji), 201);
  },
  "DELETE /api/workspaces/:workspaceId/custom-emojis/:emojiId": async ({ env, access, params }) => {
    const input = { workspaceId: params.workspaceId, emojiId: params.emojiId, actor: access };
    return json(presentCustomEmoji(await deleteCustomEmojiUseCase(input, createCustomEmojiUseCasePorts(env))));
  },
  "GET /api/workspaces/:workspaceId/custom-emojis/:emojiId/image": async ({ env, params }) => {
    const input = { workspaceId: params.workspaceId, emojiId: params.emojiId };
    const { emoji, image } = await getCustomEmojiImageUseCase(input, createCustomEmojiUseCasePorts(env));
    return new Response(image.body, {
      headers: {
        "content-type": emoji.contentType,
        "content-length": String(image.byteSize),
        // Only for members, so private; an id is never given to another image, so it can be kept.
        "cache-control": "private, max-age=31536000, immutable",
        "content-security-policy": "default-src 'none'; sandbox",
        "cross-origin-resource-policy": "same-origin",
        "x-content-type-options": "nosniff",
      },
    });
  },
} satisfies RouteHandlers;
