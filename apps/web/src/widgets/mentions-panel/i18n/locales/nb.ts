import type { LocaleTranslation } from "@/shared/i18n";
import type { mentionsPanelJa } from "../ja";

export default {
  title: "Til deg",
  empty: "Omtaler og oppgaver tildelt deg vises her.",
  viewAll: "Vis alle",
  unread: "{{count}} nye til deg",
  unread_one: "{{count}} ny til deg",
  noUnread: "Ingenting nytt til deg",
} satisfies LocaleTranslation<typeof mentionsPanelJa, "nb">;
