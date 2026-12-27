import type { LocaleTranslation } from "@/shared/i18n";
import type { inboxJa } from "../ja";

export default {
  title: "Posteingang",
  unread: "Ungelesen",
  action: {
    assigned: "hat Ihnen {{task}} zugewiesen",
    commented: "hat {{task}} kommentiert",
    mentioned: "hat Sie in {{task}} erwähnt",
  },
  someone: "Eine Automatisierung",
  aTask: "eine Aufgabe",
  time: {
    justNow: "gerade eben",
  },
  markRead: "Als gelesen markieren",
  markUnread: "Als ungelesen markieren",
  markAllRead: "Alle als gelesen markieren",
} satisfies LocaleTranslation<typeof inboxJa, "de">;
