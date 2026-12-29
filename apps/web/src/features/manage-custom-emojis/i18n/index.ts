import { defineNamespace } from "@/shared/i18n";
import { customEmojiEn } from "./en";
import { customEmojiJa } from "./ja";

export const customEmojiNs = defineNamespace(
  "customEmoji",
  {
    ja: customEmojiJa,
    en: customEmojiEn,
  },
  import.meta.glob("./locales/*.ts"),
);
