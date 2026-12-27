import type { LocaleTranslation } from "@/shared/i18n";
import type { commentJa } from "../ja";

export default {
  title: "Kommentare",
  count: "{{count}} Kommentare",
  count_one: "{{count}} Kommentar",
  empty: "Noch keine Kommentare.",
  showMore: "Weitere Kommentare anzeigen",
  expand: "Weiterlesen",
  collapse: "Weniger anzeigen",
  write: "Kommentar schreiben",
  send: "Kommentar senden",
  editComment: "Kommentar bearbeiten",
  edited: "bearbeitet",
} satisfies LocaleTranslation<typeof commentJa, "de">;
