import type { LocaleTranslation } from "@/shared/i18n";
import type { wikiJa } from "../ja";

export default {
  revisionCount: "{{count}} révisions",
  pageTitle: "Titre de la page",
  markdownBody: "Contenu Markdown",
  savePage: "Enregistrer la page",
  revisions: "Révisions",
  history: "Historique",
} satisfies LocaleTranslation<typeof wikiJa, "fr">;
