import type { LocaleTranslation } from "@/shared/i18n";
import type { inboxPageJa } from "../ja";

export default {
  tabs: {
    notifications: "Notificações",
    announcements: "Avisos",
  },
  list: "Notificações",
  show: "Mostrar",
  all: "Todas",
  unread: "Não lidas",
  unreadCount: "{{count}} não lidas",
  unreadCount_one: "{{count}} não lida",
  unreadCount_zero: "{{count}} não lidas",
  help: "Aqui chegam as tarefas atribuídas a você, os comentários nas suas tarefas e as @menções. Para mencionar alguém em um comentário, escreva “@” e o nome da pessoa (ou o e-mail dela antes do @).",
  empty: "Nenhuma notificação ainda. Elas aparecem aqui quando alguém atribui uma tarefa a você ou menciona você.",
  emptyUnread: "Nenhuma notificação não lida.",
  showMore: "Mostrar mais",
} satisfies LocaleTranslation<typeof inboxPageJa, "pt-BR">;
