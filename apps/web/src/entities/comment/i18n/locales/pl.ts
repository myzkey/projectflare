import type { LocaleTranslation } from "@/shared/i18n";
import type { commentJa } from "../ja";

export default {
  title: "Komentarze",
  count: "{{count}} komentarza",
  count_one: "{{count}} komentarz",
  count_few: "{{count}} komentarze",
  count_many: "{{count}} komentarzy",
  empty: "Brak komentarzy.",
  showMore: "Pokaż więcej komentarzy",
  expand: "Czytaj dalej",
  collapse: "Zwiń",
  write: "Napisz komentarz",
  send: "Wyślij komentarz",
  editComment: "Edytuj komentarz",
  edited: "edytowano",
} satisfies LocaleTranslation<typeof commentJa, "pl">;
