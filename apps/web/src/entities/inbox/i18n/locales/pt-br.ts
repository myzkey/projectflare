import type { LocaleTranslation } from "@/shared/i18n";
import type { inboxJa } from "../ja";

export default {
  title: "Caixa de entrada",
  unread: "Não lidas",
  action: {
    assigned: "atribuiu {{task}} a você",
    commented: "comentou em {{task}}",
    mentioned: "mencionou você em {{task}}",
  },
  someone: "Uma automação",
  aTask: "uma tarefa",
  time: {
    justNow: "agora mesmo",
  },
  markRead: "Marcar como lida",
  markUnread: "Marcar como não lida",
  markAllRead: "Marcar todas como lidas",
} satisfies LocaleTranslation<typeof inboxJa, "pt-BR">;
