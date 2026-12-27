import { defineNamespace } from "@/shared/i18n";
import { layoutEn } from "./en";
import { layoutJa } from "./ja";

export const layoutNs = defineNamespace("layout", { ja: layoutJa, en: layoutEn }, import.meta.glob("./locales/*.ts"));
