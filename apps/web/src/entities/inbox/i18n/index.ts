import { defineNamespace } from "@/shared/i18n";
import { inboxEn } from "./en";
import { inboxJa } from "./ja";

export const inboxNs = defineNamespace("inbox", { ja: inboxJa, en: inboxEn }, import.meta.glob("./locales/*.ts"));
