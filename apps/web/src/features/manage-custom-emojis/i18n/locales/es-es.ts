import type { LocaleTranslation } from "@/shared/i18n";
import type { customEmojiJa } from "../ja";

export default {
  title: "Sellos",
  help: "Los emojis propios de tu organización, para reaccionar a los comentarios. Cualquier miembro puede añadirlos; solo quien lo añadió o un administrador puede eliminarlo.",
  name: "Nombre",
  nameHelp: "Minúsculas, números, - y _ (hasta 32). Déjalo vacío para usar el nombre del archivo.",
  upload: "Subir imagen",
  fileHint: "PNG, GIF, WebP o JPEG, hasta 256 KB",
  empty: "Aún no hay sellos.",
  addedBy: "Añadido por {{name}} el {{date}}",
  delete: "Eliminar",
  deleteConfirm: "¿Eliminar {{name}}? También se eliminarán sus reacciones.",
  added: "Se ha añadido {{name}}",
  deleted: "Se ha eliminado {{name}}",
} satisfies LocaleTranslation<typeof customEmojiJa, "es-ES">;
