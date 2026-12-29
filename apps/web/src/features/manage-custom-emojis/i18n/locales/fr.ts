import type { LocaleTranslation } from "@/shared/i18n";
import type { customEmojiJa } from "../ja";

export default {
  title: "Tampons",
  help: "Les emojis propres à votre organisation, pour réagir aux commentaires. Tout membre peut en ajouter ; seuls la personne qui l'a ajouté et les admins peuvent le supprimer.",
  name: "Nom",
  nameHelp: "Lettres minuscules, chiffres, - et _ (32 au maximum). Laissez vide pour utiliser le nom du fichier.",
  upload: "Importer une image",
  fileHint: "PNG, GIF, WebP ou JPEG, 256 Ko au maximum",
  empty: "Aucun tampon pour l'instant.",
  addedBy: "Ajouté par {{name}} le {{date}}",
  delete: "Supprimer",
  deleteConfirm: "Supprimer {{name}} ? Ses réactions seront aussi supprimées.",
  added: "{{name}} ajouté",
  deleted: "{{name}} supprimé",
} satisfies LocaleTranslation<typeof customEmojiJa, "fr">;
