import type { LocaleTranslation } from "@/shared/i18n";
import type { inboxPageJa } from "../ja";

export default {
  tabs: { notifications: "Powiadomienia", announcements: "Ogłoszenia" },
  list: "Powiadomienia",
  show: "Pokaż",
  all: "Wszystkie",
  unread: "Nieprzeczytane",
  unreadCount: "Nieprzeczytane: {{count}}",
  help: "Trafiają tu zadania przypisane do Ciebie, komentarze do Twoich zadań i @wzmianki. Aby wspomnieć kogoś w komentarzu, napisz „@” i jego nazwę (lub część adresu e-mail przed @).",
  empty: "Brak powiadomień. Pojawią się tutaj, gdy ktoś przypisze Ci zadanie lub o Tobie wspomni.",
  emptyUnread: "Brak nieprzeczytanych powiadomień.",
  showMore: "Pokaż więcej",
} satisfies LocaleTranslation<typeof inboxPageJa, "pl">;
