import type { LocaleTranslation } from "@/shared/i18n";
import type { customEmojiJa } from "../ja";

export default {
  title: "Stempel",
  help: "Eigene Emojis eurer Organisation, um auf Kommentare zu reagieren. Alle Mitglieder können welche hinzufügen; löschen können sie die Person, die sie hinzugefügt hat, und Admins.",
  name: "Name",
  nameHelp: "Kleinbuchstaben, Ziffern, - und _ (bis zu 32). Leer lassen, um den Dateinamen zu verwenden.",
  upload: "Bild hochladen",
  fileHint: "PNG, GIF, WebP oder JPEG, bis 256 KB",
  empty: "Noch keine Stempel.",
  addedBy: "Hinzugefügt von {{name}} am {{date}}",
  delete: "Löschen",
  deleteConfirm: "{{name}} löschen? Die Reaktionen damit werden ebenfalls entfernt.",
  added: "{{name}} hinzugefügt",
  deleted: "{{name}} gelöscht",
} satisfies LocaleTranslation<typeof customEmojiJa, "de">;
