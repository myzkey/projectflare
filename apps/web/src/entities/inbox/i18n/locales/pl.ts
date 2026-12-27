import type { LocaleTranslation } from "@/shared/i18n";
import type { inboxJa } from "../ja";

export default {
  title: "Powiadomienia",
  unread: "Nieprzeczytane",
  action: {
    assigned: "Przypisano Ci {{task}} · {{actor}}",
    commented: "Skomentowano {{task}} · {{actor}}",
    mentioned: "Wspomniano o Tobie w {{task}} · {{actor}}",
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
