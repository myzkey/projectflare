import type { LocaleTranslation } from "@/shared/i18n";
import type { mentionsPanelJa } from "../ja";

export default {
  title: "Für Sie",
  empty: "Erwähnungen und Ihnen zugewiesene Aufgaben erscheinen hier.",
  viewAll: "Alle anzeigen",
  unread: "{{count}} neu für Sie",
  noUnread: "Nichts Neues für Sie",
} satisfies LocaleTranslation<typeof mentionsPanelJa, "de">;
