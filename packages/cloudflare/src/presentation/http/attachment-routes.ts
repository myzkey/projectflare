import {
  getAttachmentContentUseCase,
  listAttachmentsUseCase,
  uploadAttachmentUseCase,
} from "@projectflare/core/application/usecases/manage-attachments";
import { attachmentEtag, attachmentHeaders, type AttachmentOwnerType } from "@projectflare/core/domain/attachment";
import { ApplicationError } from "@projectflare/core/domain/errors";
import { createAttachmentUseCasePorts } from "../../infrastructure/adapters";
import type { Env } from "../../infrastructure/cloudflare/env";
import type { AccessUser } from "../../infrastructure/cloudflare/identity/access-user";
import { presentAttachment, presentAttachments } from "../attachment-presenter";
import type { RouteHandlers } from "./api-route";
import { bodyCutOff } from "./request-limits";
import { json } from "./responses";

/** The files attached to tasks and wiki pages, and their content. */
export const attachmentRoutes = {
  "GET /api/tasks/:taskId/attachments": async ({ env, params }) =>
    json(await listAttachments(env, "task", params.taskId)),
  "POST /api/tasks/:taskId/attachments": async ({ request, env, access, params }) =>
    json(await uploadAttachment(request, env, access.user, "task", params.taskId), 201),
  "GET /api/wiki/:pageId/attachments": async ({ env, params }) =>
    json(await listAttachments(env, "wiki_page", params.pageId)),
  "POST /api/wiki/:pageId/attachments": async ({ request, env, access, params }) =>
    json(await uploadAttachment(request, env, access.user, "wiki_page", params.pageId), 201),
  "GET /api/attachments/:attachmentId/content": async ({ request, env, params }) =>
    attachmentContent(request, env, params.attachmentId),
} satisfies RouteHandlers;

async function listAttachments(env: Env, ownerType: AttachmentOwnerType, ownerId: string) {
  return presentAttachments(await listAttachmentsUseCase({ ownerType, ownerId }, createAttachmentUseCasePorts(env)));
}

async function uploadAttachment(
  request: Request,
  env: Env,
  user: AccessUser,
  ownerType: AttachmentOwnerType,
  ownerId: string,
) {
  // A body that is not multipart form data (or is cut off) is the caller's mistake: 400 (413 past the limit).
  const form = await request.formData().catch(() => {
    throw bodyCutOff(request) ?? new ApplicationError("invalid_form_data", 400);
  });
  const file = form.get("file");
  if (!(file instanceof File)) throw new ApplicationError("attachment_file_required", 400);

  const attachment = await uploadAttachmentUseCase(
    {
      ownerType,
      ownerId,
      filename: file.name,
      contentType: file.type || "application/octet-stream",
      body: await file.arrayBuffer(),
      createdByUserId: user.id,
    },
    createAttachmentUseCasePorts(env),
  );
  return presentAttachment(attachment);
}

async function attachmentContent(request: Request, env: Env, attachmentId: string) {
  // The caller's access was checked just now: a copy the browser kept may be shown again.
  if (request.headers.get("if-none-match")?.includes(attachmentEtag(attachmentId))) {
    return new Response(null, {
      status: 304,
      headers: { etag: attachmentEtag(attachmentId), "cache-control": "private, no-cache" },
    });
  }
  const content = await getAttachmentContentUseCase(attachmentId, createAttachmentUseCasePorts(env));
  return new Response(content.body, {
    headers: {
      ...attachmentHeaders(content.attachment, content.contentType),
      "content-length": String(content.byteSize),
    },
  });
}
