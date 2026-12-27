import type { LocaleTranslation } from "@/shared/i18n";
import type { inboxPageJa } from "../ja";

export default {
  tabs: { notifications: "Notifications", announcements: "Annonces" },
  list: "Notifications",
  show: "Afficher",
  all: "Toutes",
  unread: "Non lues",
  unreadCount: "{{count}} non lues",
  unreadCount_one: "{{count}} non lue",
  unreadCount_many: "{{count}} non lues",
  help: "Les tâches qui vous sont assignées, les commentaires sur vos tâches et les @mentions arrivent ici. Pour mentionner quelqu’un dans un commentaire, écrivez « @ » suivi de son nom (ou de la partie de son e-mail avant le @).",
  empty:
    "Aucune notification pour le moment. Elles s’affichent ici lorsque quelqu’un vous assigne une tâche ou vous mentionne.",
  emptyUnread: "Aucune notification non lue.",
  showMore: "Afficher plus",
} satisfies LocaleTranslation<typeof inboxPageJa, "fr">;
