import type { TranslationOf } from "@/shared/i18n";
import type { commentJa } from "./ja";

export const commentEn = {
  expand: "Read more",
  collapse: "Show less",
  write: "Write a comment",
  send: "Send comment",
  editComment: "Edit comment",
  edited: "edited",
} as const satisfies TranslationOf<typeof commentJa>;
