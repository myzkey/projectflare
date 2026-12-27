import type { LocaleTranslation } from "@/shared/i18n";
import type { mentionsPanelJa } from "../ja";

export default {
  title: "Pour vous",
  empty: "Les mentions et les tâches qui vous sont assignées s’afficheront ici.",
  viewAll: "Tout afficher",
  unread: "{{count}} nouveautés pour vous",
  unread_one: "{{count}} nouveauté pour vous",
  unread_many: "{{count}} nouveautés pour vous",
  noUnread: "Rien de nouveau pour vous",
} satisfies LocaleTranslation<typeof mentionsPanelJa, "fr">;
