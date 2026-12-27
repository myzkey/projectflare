import type { LocaleTranslation } from "@/shared/i18n";
import type { inboxPageJa } from "../ja";

export default {
  list: "Notificaciones",
  show: "Mostrar",
  all: "Todas",
  tabs: { notifications: "Notificaciones", announcements: "Anuncios" },
  unread: "No leídas",
  unreadCount: "{{count}} sin leer",
  help: "Aquí llegan las tareas que te asignan, los comentarios en tus tareas y las @menciones. Para mencionar a alguien en un comentario, escribe “@” y su nombre (o la parte de su correo antes de la @).",
  empty: "Aún no hay notificaciones. Aparecerán aquí cuando alguien te asigne una tarea o te mencione.",
  emptyUnread: "No hay notificaciones sin leer.",
  showMore: "Mostrar más",
} satisfies LocaleTranslation<typeof inboxPageJa, "es-419">;
