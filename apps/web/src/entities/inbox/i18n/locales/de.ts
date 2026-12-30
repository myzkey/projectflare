import type { LocaleTranslation } from "@/shared/i18n";
import type { inboxJa } from "../ja";

export default {
  unread: "Ungelesen",
  action: {
    assigned: "{{actor}} hat Ihnen {{task}} zugewiesen",
    commented: "{{actor}} hat {{task}} kommentiert",
    mentioned: "{{actor}} hat Sie in {{task}} erwähnt",
  },
  someone: "Eine Automatisierung",
  assignedByAutomation: "Eine Automatisierung hat Ihnen {{task}} zugewiesen",
  aTask: "eine Aufgabe",
  time: {
    justNow: "gerade eben",
  },
  markRead: "Als gelesen markieren",
  markUnread: "Als ungelesen markieren",
  markAllRead: "Alle als gelesen markieren",
} satisfies LocaleTranslation<typeof inboxJa, "de">;
