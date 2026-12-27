import type { LocaleTranslation } from "@/shared/i18n";
import type { commentJa } from "../ja";

export default {
  title: "Kommentarer",
  count: "{{count}} kommentarer",
  count_one: "{{count}} kommentar",
  empty: "Ingen kommentarer ennå.",
  showMore: "Vis flere kommentarer",
  expand: "Les mer",
  collapse: "Vis mindre",
  write: "Skriv kommentar",
  send: "Send kommentar",
  editComment: "Rediger kommentar",
  edited: "redigert",
} satisfies LocaleTranslation<typeof commentJa, "nb">;
