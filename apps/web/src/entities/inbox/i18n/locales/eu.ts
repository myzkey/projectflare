import type { LocaleTranslation } from "@/shared/i18n";
import type { inboxJa } from "../ja";

export default {
  unread: "Irakurri gabeak",
  action: {
    assigned: "{{actor}}: {{task}} zuri esleitu dizu",
    commented: "{{actor}}: iruzkina egin du hemen: {{task}}",
    mentioned: "{{actor}}: aipatu zaitu hemen: {{task}}",
  },
  someone: "Automatizazioa",
  assignedByAutomation: "Automatizazioa: {{task}} zuri esleitu dizu",
  aTask: "zeregin bat",
  time: {
    justNow: "oraintxe",
  },
  markRead: "Markatu irakurritzat",
  markUnread: "Markatu irakurri gabetzat",
  markAllRead: "Markatu denak irakurritzat",
} satisfies LocaleTranslation<typeof inboxJa, "eu">;
