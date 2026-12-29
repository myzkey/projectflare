import type { LocaleTranslation } from "@/shared/i18n";
import type { customEmojiJa } from "../ja";

export default {
  title: "Sellos",
  help: "Los emojis propios de tu organización, para reaccionar a los comentarios. Cualquier miembro puede agregarlos; solo quien lo agregó o un administrador puede eliminarlo.",
  name: "Nombre",
  nameHelp: "Minúsculas, números, - y _ (hasta 32). Déjalo vacío para usar el nombre del archivo.",
  upload: "Subir imagen",
  fileHint: "PNG, GIF, WebP o JPEG, hasta 256 KB",
  empty: "Todavía no hay sellos.",
  addedBy: "Agregado por {{name}} el {{date}}",
  delete: "Eliminar",
  deleteConfirm: "¿Eliminar {{name}}? También se eliminarán sus reacciones.",
  added: "Se agregó {{name}}",
  deleted: "Se eliminó {{name}}",
} satisfies LocaleTranslation<typeof customEmojiJa, "es-419">;
