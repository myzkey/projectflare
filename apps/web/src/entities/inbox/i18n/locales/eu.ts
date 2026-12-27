import type { LocaleTranslation } from "@/shared/i18n";
import type { inboxJa } from "../ja";

export default {
  title: "Sarrera-ontzia",
  unread: "Irakurri gabeak",
  action: {
    assigned: "zuri esleitu dizu: {{task}}",
    commented: "iruzkina egin du hemen: {{task}}",
    mentioned: "aipatu zaitu hemen: {{task}}",
  },
  someone: "Automatizazio batek",
  aTask: "zeregin bat",
  time: {
    justNow: "oraintxe",
  },
  markRead: "Markatu irakurritzat",
  markUnread: "Markatu irakurri gabetzat",
  markAllRead: "Markatu denak irakurritzat",
} satisfies LocaleTranslation<typeof inboxJa, "eu">;
