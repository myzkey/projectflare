import { detectAttachmentType } from "./attachment";
import { ApplicationError } from "./errors";
import { invalid } from "./values";

/**
 * An organization's own emoji (a stamp): an image under a name, given as a reaction like any emoji
 * (`customEmojiReaction`). Any member may add one; its uploader or an admin may delete it.
 */
export type CustomEmoji = {
  id: string;
  workspaceId: string;
  /** Lowercase letters, digits, `_` and `-`, unique in the organization: shown as `:name:`. */
  name: string;
  /** Where the image is in the file bucket. */
  objectKey: string;
  contentType: string;
  byteSize: number;
  /** Null when the uploader's account is gone. */
  createdByUserId: string | null;
  /** Read with it: the uploader's name. */
  createdByName?: string | null;
  createdAt: string;
};

/**
 * How many an organization may have, how large one image may be (small: it is shown at text size), and how long a
 * name may be.
 */
export const customEmojiLimits = { perWorkspace: 500, maxBytes: 256 * 1024, nameLength: 32 } as const;

const nameShape = new RegExp(`^[a-z0-9][a-z0-9_-]{0,${customEmojiLimits.nameLength - 1}}$`);

/**
 * A name as typed, with or without its colons (`:ship-it:`), any case: 1 to 32 lowercase letters, digits, `_` or
 * `-`, starting with a letter or digit (`invalid_custom_emoji_name` otherwise).
 */
export function parseCustomEmojiName(value: unknown, field = "name"): string {
  if (typeof value !== "string") invalid("invalid_custom_emoji_name", field);
  const name = value
    .trim()
    .replace(/^:(.*):$/, "$1")
    .toLowerCase();
  if (!nameShape.test(name)) invalid("invalid_custom_emoji_name", field);
  return name;
}

/** The images an emoji may be: still or animated, as their content says, never SVG (it is a document). */
const imageTypes = new Set(["image/png", "image/gif", "image/webp", "image/jpeg"]);

/** Checks an uploaded image and returns the type its content has. */
export function checkCustomEmojiImage(bytes: Uint8Array): string {
  if (!bytes.byteLength) throw new ApplicationError("custom_emoji_image_required", 400);
  if (bytes.byteLength > customEmojiLimits.maxBytes) {
    throw new ApplicationError("custom_emoji_too_large", 413, { maxBytes: customEmojiLimits.maxBytes });
  }
  const type = detectAttachmentType(bytes);
  if (!type || !imageTypes.has(type)) throw new ApplicationError("custom_emoji_type_not_allowed", 400);
  return type;
}

/** Where an emoji's image is kept: apart from the projects' files, under its organization. */
export function customEmojiObjectKey(workspaceId: string, emojiId: string): string {
  return `${workspaceId}/custom-emojis/${emojiId}`;
}

const reactionPrefix = "custom:";
const idShape = /^[A-Za-z0-9_-]{1,64}$/;

/** The reaction that gives an organization's emoji: `custom:<id>`. */
export function customEmojiReaction(emojiId: string): string {
  return `${reactionPrefix}${emojiId}`;
}

/** The emoji a reaction gives, when it is an organization's emoji; null for any other reaction. */
export function customEmojiIdOf(content: string): string | null {
  if (!content.startsWith(reactionPrefix)) return null;
  const id = content.slice(reactionPrefix.length);
  return idShape.test(id) ? id : null;
}

/**
 * Where an emoji's name may stand in text, as `:ship-it:` (Slack's shortcodes): not right after a Latin letter, a
 * digit or `_` (`10:30:45`, `a:b:c` are none), nor running on into one. Names are as stored, lowercase. Code, links
 * and URLs are not text: the Markdown renderer gives only plain text to `findEmojiShortcodes`.
 */
const shortcodeEdge = { start: String.raw`(?<![A-Za-z0-9_])`, end: String.raw`(?![A-Za-z0-9_])` };
const shortcodePattern = new RegExp(
  String.raw`${shortcodeEdge.start}:([a-z0-9][a-z0-9_-]{0,${customEmojiLimits.nameLength - 1}}):${shortcodeEdge.end}`,
  "g",
);

/** An emoji named in text: `text` as written (`:ship-it:`), `name` without its colons, `index` where it starts. */
export type EmojiShortcode = { index: number; text: string; name: string };

/** The emoji names in a run of plain text, in order (see shortcodePattern for where one may stand). */
export function findEmojiShortcodes(text: string): EmojiShortcode[] {
  if (!text.includes(":")) return [];
  return [...text.matchAll(shortcodePattern)].map((match) => ({
    index: match.index,
    text: match[0],
    name: match[1] ?? "",
  }));
}

const typedShortcodePattern = new RegExp(
  String.raw`${shortcodeEdge.start}:([A-Za-z0-9_-]{1,${customEmojiLimits.nameLength}})$`,
);

/**
 * A name being written at the end of `text` (the text before the caret), standing where `findEmojiShortcodes` takes
 * one: `:` and at least one letter, digit, `_` or `-` (`:sh`). `query` is what follows `:`, lowercase. For
 * suggestions while writing.
 */
export function typedEmojiShortcode(text: string): { index: number; query: string } | null {
  const match = typedShortcodePattern.exec(text);
  return match ? { index: match.index, query: (match[1] ?? "").toLowerCase() } : null;
}
