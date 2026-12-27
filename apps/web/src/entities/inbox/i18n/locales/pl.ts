import type { LocaleTranslation } from "@/shared/i18n";
import type { inboxJa } from "../ja";

export default {
  title: "Powiadomienia",
  unread: "Nieprzeczytane",
  action: {
    assigned: "przypisano Ci {{task}}",
    commented: "skomentowano {{task}}",
    mentioned: "wspomniano o Tobie w {{task}}",
  },
  someone: "Automatyzacja",
  aTask: "zadanie",
  time: {
    justNow: "przed chwilą",
  },
  markRead: "Oznacz jako przeczytane",
  markUnread: "Oznacz jako nieprzeczytane",
  markAllRead: "Oznacz wszystkie jako przeczytane",
} satisfies LocaleTranslation<typeof inboxJa, "pl">;
