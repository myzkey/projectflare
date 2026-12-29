import type { LocaleTranslation } from "@/shared/i18n";
import type { customEmojiJa } from "../ja";

export default {
  title: "Stempler",
  help: "Organisasjonens egne emojier, til å reagere på kommentarer. Alle medlemmer kan legge til; den som la det til eller en administrator kan slette det.",
  name: "Navn",
  nameHelp: "Små bokstaver, tall, - og _ (opptil 32). La stå tomt for å bruke filnavnet.",
  upload: "Last opp bilde",
  fileHint: "PNG, GIF, WebP eller JPEG, opptil 256 KB",
  empty: "Ingen stempler ennå.",
  addedBy: "Lagt til av {{name}} {{date}}",
  delete: "Slett",
  deleteConfirm: "Vil du slette {{name}}? Reaksjonene med det fjernes også.",
  added: "La til {{name}}",
  deleted: "Slettet {{name}}",
} satisfies LocaleTranslation<typeof customEmojiJa, "nb">;
