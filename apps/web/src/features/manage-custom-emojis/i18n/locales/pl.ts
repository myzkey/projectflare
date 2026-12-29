import type { LocaleTranslation } from "@/shared/i18n";
import type { customEmojiJa } from "../ja";

export default {
  title: "Naklejki",
  help: "Własne emoji organizacji do reagowania na komentarze. Każdy członek może je dodać; usunąć może osoba, która je dodała, lub administrator.",
  name: "Nazwa",
  nameHelp: "Małe litery, cyfry, - i _ (do 32). Zostaw puste, aby użyć nazwy pliku.",
  upload: "Prześlij obraz",
  fileHint: "PNG, GIF, WebP lub JPEG, do 256 KB",
  empty: "Nie ma jeszcze naklejek.",
  addedBy: "Dodane przez {{name}} {{date}}",
  delete: "Usuń",
  deleteConfirm: "Usunąć {{name}}? Reakcje z nią również zostaną usunięte.",
  added: "Dodano {{name}}",
  deleted: "Usunięto {{name}}",
} satisfies LocaleTranslation<typeof customEmojiJa, "pl">;
