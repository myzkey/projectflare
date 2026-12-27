import type { LocaleTranslation } from "@/shared/i18n";
import type { inboxPageJa } from "../ja";

export default {
  list: "Benachrichtigungen",
  show: "Anzeigen",
  all: "Alle",
  tabs: { notifications: "Benachrichtigungen", announcements: "Mitteilungen" },
  unread: "Ungelesen",
  unreadCount: "{{count}} ungelesen",
  help: "Ihnen zugewiesene Aufgaben, Kommentare zu Ihren Aufgaben und @Erwähnungen landen hier. Um jemanden in einem Kommentar zu erwähnen, schreiben Sie „@“ und den Namen (oder den Teil der E-Mail-Adresse vor dem @).",
  empty: "Noch keine Benachrichtigungen. Sie erscheinen hier, wenn Ihnen jemand eine Aufgabe zuweist oder Sie erwähnt.",
  emptyUnread: "Keine ungelesenen Benachrichtigungen.",
  showMore: "Mehr anzeigen",
} satisfies LocaleTranslation<typeof inboxPageJa, "de">;
