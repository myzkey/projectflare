import type { LocaleTranslation } from "@/shared/i18n";
import type { mentionsPanelJa } from "../ja";

export default {
  title: "Para você",
  empty: "Menções e tarefas atribuídas a você aparecerão aqui.",
  viewAll: "Ver tudo",
  unread: "{{count}} novidades para você",
  unread_one: "{{count}} novidade para você",
  unread_zero: "{{count}} novidades para você",
  noUnread: "Nada novo para você",
} satisfies LocaleTranslation<typeof mentionsPanelJa, "pt-BR">;
