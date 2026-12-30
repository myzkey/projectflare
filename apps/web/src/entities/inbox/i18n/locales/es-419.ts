import type { LocaleTranslation } from "@/shared/i18n";
import type { inboxJa } from "../ja";

export default {
  unread: "No leídas",
  action: {
    assigned: "{{actor}} te asignó {{task}}",
    commented: "{{actor}} comentó en {{task}}",
    mentioned: "{{actor}} te mencionó en {{task}}",
  },
  someone: "Una automatización",
  assignedByAutomation: "Una automatización te asignó {{task}}",
  aTask: "una tarea",
  time: {
    justNow: "justo ahora",
  },
  markRead: "Marcar como leída",
  markUnread: "Marcar como no leída",
  markAllRead: "Marcar todas como leídas",
} satisfies LocaleTranslation<typeof inboxJa, "es-419">;
