import type { LocaleTranslation } from "@/shared/i18n";
import type { inboxJa } from "../ja";

export default {
  unread: "Ulest",
  action: {
    assigned: "{{actor}} tildelte deg {{task}}",
    commented: "{{actor}} kommenterte {{task}}",
    mentioned: "{{actor}} nevnte deg i {{task}}",
  },
  someone: "En automatisering",
  assignedByAutomation: "En automatisering tildelte deg {{task}}",
  aTask: "en oppgave",
  time: {
    justNow: "akkurat nå",
  },
  markRead: "Merk som lest",
  markUnread: "Merk som ulest",
  markAllRead: "Merk alle som lest",
} satisfies LocaleTranslation<typeof inboxJa, "nb">;
