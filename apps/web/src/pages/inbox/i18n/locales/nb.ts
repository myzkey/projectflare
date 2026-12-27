import type { LocaleTranslation } from "@/shared/i18n";
import type { inboxPageJa } from "../ja";

export default {
  list: "Varsler",
  show: "Vis",
  all: "Alle",
  tabs: { notifications: "Varsler", announcements: "Kunngjøringer" },
  unread: "Ulest",
  unreadCount: "{{count}} uleste",
  unreadCount_one: "{{count}} ulest",
  help: "Oppgaver du blir tildelt, kommentarer på oppgavene dine og @omtaler kommer hit. For å nevne noen i en kommentar skriver du «@» og navnet deres (eller e-posten deres før @).",
  empty: "Ingen varsler ennå. De vises her når noen tildeler deg en oppgave eller nevner deg.",
  emptyUnread: "Ingen uleste varsler.",
  showMore: "Vis flere",
} satisfies LocaleTranslation<typeof inboxPageJa, "nb">;
