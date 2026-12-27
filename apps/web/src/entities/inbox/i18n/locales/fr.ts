import type { LocaleTranslation } from "@/shared/i18n";
import type { inboxJa } from "../ja";

export default {
  title: "Boîte de réception",
  unread: "Non lus",
  action: {
    assigned: "vous a assigné {{task}}",
    commented: "a commenté {{task}}",
    mentioned: "vous a mentionné dans {{task}}",
  },
  someone: "Une automatisation",
  aTask: "une tâche",
  time: {
    justNow: "à l’instant",
  },
  markRead: "Marquer comme lu",
  markUnread: "Marquer comme non lu",
  markAllRead: "Tout marquer comme lu",
} satisfies LocaleTranslation<typeof inboxJa, "fr">;
