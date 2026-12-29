import type { TranslationOf } from "@/shared/i18n";
import type { customEmojiJa } from "./ja";

export const customEmojiEn = {
  title: "Stamps",
  help: "Your organization's own emoji, for reacting to comments. Any member can add one; whoever added it or an admin can delete it.",
  name: "Name",
  nameHelp: "Lowercase letters, numbers, - and _ (up to 32). Leave it empty to use the file name.",
  upload: "Upload image",
  fileHint: "PNG, GIF, WebP or JPEG, up to 256 KB",
  empty: "No stamps yet.",
  addedBy: "Added by {{name}} on {{date}}",
  delete: "Delete",
  deleteConfirm: "Delete {{name}}? Its reactions are removed too.",
  added: "Added {{name}}",
  deleted: "Deleted {{name}}",
} as const satisfies TranslationOf<typeof customEmojiJa>;
