import type { LocaleTranslation } from "@/shared/i18n";
import type { wikiJa } from "../ja";

export default {
  pages: "Orriak",
  pageCount: "{{count}} orri",
  revisionCount: "{{count}} berrikuspen",
  pageTitle: "Orriaren izenburua",
  markdownBody: "Markdown edukia",
  savePage: "Gorde orria",
  revisions: "Berrikuspenak",
  history: "Historia",
} satisfies LocaleTranslation<typeof wikiJa, "eu">;
