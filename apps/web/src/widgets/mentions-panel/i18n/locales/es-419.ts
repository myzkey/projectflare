import type { LocaleTranslation } from "@/shared/i18n";
import type { mentionsPanelJa } from "../ja";

export default {
  title: "Para ti",
  empty: "Aquí aparecerán las menciones y las tareas que te asignen.",
  viewAll: "Ver todo",
  unread: "{{count}} nuevas para ti",
  unread_one: "{{count}} nueva para ti",
  noUnread: "Nada nuevo para ti",
} satisfies LocaleTranslation<typeof mentionsPanelJa, "es-419">;
