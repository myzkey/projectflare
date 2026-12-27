import type { LocaleTranslation } from "@/shared/i18n";
import type { mentionsPanelJa } from "../ja";

export default {
  title: "Zuretzat",
  empty: "Aipamenak eta zuri esleitutako zereginak hemen agertuko dira.",
  viewAll: "Ikusi denak",
  unread: "{{count}} berri zuretzat",
  noUnread: "Ez dago ezer berririk zuretzat",
} satisfies LocaleTranslation<typeof mentionsPanelJa, "eu">;
