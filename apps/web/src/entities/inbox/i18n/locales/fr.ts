import type { LocaleTranslation } from "@/shared/i18n";
import type { inboxJa } from "../ja";

export default {
  unread: "Non lus",
  action: {
    assigned: "{{actor}} vous a assigné {{task}}",
    commented: "{{actor}} a commenté {{task}}",
    mentioned: "{{actor}} vous a mentionné dans {{task}}",
  },
  someone: "Une automatisation",
  assignedByAutomation: "Une automatisation vous a assigné {{task}}",
  aTask: "une tâche",
  time: {
    justNow: "à l’instant",
  },
  markRead: "Marquer comme lu",
  markUnread: "Marquer comme non lu",
  markAllRead: "Tout marquer comme lu",
} satisfies LocaleTranslation<typeof inboxJa, "fr">;
