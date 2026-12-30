import type { LocaleTranslation } from "@/shared/i18n";
import type { inboxJa } from "../ja";

export default {
  unread: "Não lidas",
  action: {
    assigned: "{{actor}} atribuiu {{task}} a você",
    commented: "{{actor}} comentou em {{task}}",
    mentioned: "{{actor}} mencionou você em {{task}}",
  },
  someone: "Uma automação",
  assignedByAutomation: "Uma automação atribuiu {{task}} a você",
  aTask: "uma tarefa",
  time: {
    justNow: "agora mesmo",
  },
  markRead: "Marcar como lida",
  markUnread: "Marcar como não lida",
  markAllRead: "Marcar todas como lidas",
} satisfies LocaleTranslation<typeof inboxJa, "pt-BR">;
