import type { LocaleTranslation } from "@/shared/i18n";
import type { mentionsPanelJa } from "../ja";

export default {
  title: "Dla Ciebie",
  empty: "Tutaj pojawią się wzmianki i zadania przypisane do Ciebie.",
  viewAll: "Pokaż wszystkie",
  unread: "Nowe dla Ciebie: {{count}}",
  noUnread: "Nic nowego dla Ciebie",
} satisfies LocaleTranslation<typeof mentionsPanelJa, "pl">;
