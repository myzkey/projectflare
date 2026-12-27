import { ApplicationError } from "./errors";

export type AttachmentOwnerType = "task" | "wiki_page";

/**
 * A file attached to a task or a wiki page, as the domain sees it: camelCase fields, independent of how a database
 * stores it (the repositories' mapper) or how HTTP shows it (presentation/attachment-presenter.ts).
 */
export type Attachment = {
  id: string;
  workspaceId: string;
  projectId: string;
  /** Where its bytes are kept in the file storage. */
  objectKey: string;
  filename: string;
  /** The type its content has (checkAttachment), never the one the uploader declared. */
  contentType: string;
  byteSize: number;
  /** What it is attached to. */
  ownerType: AttachmentOwnerType;
  ownerId: string;
  createdByUserId: string | null;
  createdAt: string;
};

/** An attachment with the link its content is served at and the Markdown that shows it. */
export type PublicAttachment = Attachment & {
  url: string;
  markdown: string;
};

/**
 * The files that can be attached: images and videos that cannot run scripts. The type is read from the file's first
 * bytes, never taken from the uploader, since the file is served from the app's own origin. SVG is not among them:
 * opened on its own it is a document, whose scripts would act as whoever opens it.
 */
const attachableTypes = new Set([
  "image/png",
  "image/jpeg",
  "image/gif",
  "image/webp",
  "image/avif",
  "image/heic",
  "video/mp4",
  "video/quicktime",
  "video/webm",
]);

/** The largest upload: a video. The request's body is cut off a little above it. */
export const maxAttachmentBytes = 32 * 1024 * 1024;
const maxImageBytes = 8 * 1024 * 1024;

/** The type of an attachable file by its content, or null. */
export function detectAttachmentType(bytes: Uint8Array): string | null {
  const text = (start: number, end: number) => String.fromCharCode(...bytes.subarray(start, end));
  const startsWith = (...signature: number[]) => signature.every((byte, index) => bytes[index] === byte);
  if (startsWith(0x89, 0x50, 0x4e, 0x47)) return "image/png";
  if (startsWith(0xff, 0xd8, 0xff)) return "image/jpeg";
  if (text(0, 4) === "GIF8") return "image/gif";
  if (text(0, 4) === "RIFF" && text(8, 12) === "WEBP") return "image/webp";
  if (startsWith(0x1a, 0x45, 0xdf, 0xa3)) return "video/webm";
  if (text(4, 8) === "ftyp") {
    const brand = text(8, 12);
    if (brand === "avif" || brand === "avis") return "image/avif";
    if (/^(hei[cmsx]|hev[cmsx]|mif1|msf1)$/.test(brand)) return "image/heic";
    return brand === "qt  " ? "video/quicktime" : "video/mp4";
  }
  return null;
}

/**
 * Checks an upload and returns the type to store: the one its content has. The declared type must be of the same
 * kind (an image or a video); a wrong one within the kind (a JPEG named .png) is common and harmless.
 */
export function checkAttachment(declaredType: string, bytes: Uint8Array): string {
  if (!bytes.byteLength) throw new ApplicationError("attachment_empty", 400);
  const kind = /^(image|video)\//.exec(declaredType.trim().toLowerCase())?.[1];
  if (!kind) throw new ApplicationError("attachment_media_required", 400);
  if (bytes.byteLength > (kind === "video" ? maxAttachmentBytes : maxImageBytes)) {
    throw new ApplicationError("attachment_too_large", 413);
  }
  const type = detectAttachmentType(bytes);
  if (!type?.startsWith(`${kind}/`)) throw new ApplicationError("attachment_type_not_allowed", 400);
  return type;
}

/**
 * The headers a stored file is served with. Files from before types were checked may be anything: only the types
 * above open in the browser. An SVG still shows inside a page (as an image, where its scripts do not run) but is
 * downloaded when opened; anything else is bytes to download. Whatever it is, it is sandboxed and never sniffed.
 */
export function attachmentHeaders(attachment: Pick<Attachment, "id" | "filename">, storedType: string) {
  const type = storedType.split(";")[0]?.trim().toLowerCase() ?? "";
  const inline = attachableTypes.has(type);
  return {
    "content-type": inline || type === "image/svg+xml" ? type : "application/octet-stream",
    "content-disposition": contentDisposition(inline ? "inline" : "attachment", attachment.filename),
    "content-security-policy":
      "default-src 'none'; img-src 'self'; media-src 'self'; style-src 'unsafe-inline'; sandbox",
    "cross-origin-resource-policy": "same-origin",
    "x-content-type-options": "nosniff",
    // Kept by the browser, but shown only after asking again: someone removed from the project no longer sees it.
    "cache-control": "private, no-cache",
    etag: attachmentEtag(attachment.id),
  };
}

/** An attachment's content never changes, so its id is its version. */
export function attachmentEtag(id: string) {
  return `"${id.replace(/[^\w-]/g, "")}"`;
}

/** RFC 6266: a plain ASCII name for old clients, and the real one percent-encoded (no quote or line break gets out). */
function contentDisposition(kind: "inline" | "attachment", filename: string) {
  const ascii = filename.replace(/[^\x20-\x7e]|["\\%]/g, "_");
  const encoded = encodeURIComponent(filename.replace(/\p{Surrogate}/gu, "_")).replace(
    /['()*]/g,
    (char) => `%${char.charCodeAt(0).toString(16).toUpperCase()}`,
  );
  return `${kind}; filename="${ascii}"; filename*=UTF-8''${encoded}`;
}

/** The longest attachment filename in characters (UTF-16 code units, as the other limits count). */
export const maxAttachmentFilenameLength = 255;

/**
 * The filename an upload is stored under: control characters removed, trimmed, "upload" when nothing is left, and
 * cut to maxAttachmentFilenameLength. A longer name loses the end of its stem, not its extension (when it has a short
 * one), and never half of a character.
 */
export function attachmentFilename(value: string): string {
  const name = value.replace(/\p{Cc}/gu, "").trim() || "upload";
  if (name.length <= maxAttachmentFilenameLength) return name;
  const dot = name.lastIndexOf(".");
  const extension = dot > 0 && name.length - dot <= 16 ? name.slice(dot) : "";
  return `${cut(name.slice(0, name.length - extension.length), maxAttachmentFilenameLength - extension.length).trimEnd()}${extension}`;
}

/** The longest start of `text` within `max` code units that does not split a surrogate pair. */
function cut(text: string, max: number) {
  let end = Math.min(max, text.length);
  const last = text.charCodeAt(end - 1);
  if (end < text.length && last >= 0xd800 && last <= 0xdbff) end -= 1;
  return text.slice(0, end);
}

export function attachmentObjectKey(input: {
  workspaceId: string;
  projectId: string;
  ownerType: AttachmentOwnerType;
  ownerId: string;
  attachmentId: string;
  filename: string;
}) {
  const safeName = input.filename.replace(/[^a-zA-Z0-9._-]+/g, "-").replace(/^-+|-+$/g, "") || "upload";
  return [input.workspaceId, input.projectId, input.ownerType, input.ownerId, `${input.attachmentId}-${safeName}`].join(
    "/",
  );
}

export function publicAttachment(attachment: Attachment): PublicAttachment {
  const url = `/api/attachments/${attachment.id}/content`;
  const markdown = attachment.contentType.startsWith("video/")
    ? `[${attachment.filename}](${url})`
    : `![${attachment.filename}](${url})`;
  return {
    ...attachment,
    url,
    markdown,
  };
}
