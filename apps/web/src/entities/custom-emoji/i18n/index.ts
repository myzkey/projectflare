import { defineNamespace } from "@/shared/i18n";
import { emojiEn } from "./en";
import { emojiJa } from "./ja";

export const emojiNs = defineNamespace("emoji", { ja: emojiJa, en: emojiEn }, import.meta.glob("./locales/*.ts"));
