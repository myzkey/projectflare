import type { LocaleTranslation } from "@/shared/i18n";
import type { commentJa } from "../ja";

export default {
  title: "Comentarios",
  count_one: "{{count}} comentario",
  count_many: "{{count}} comentarios",
  count: "{{count}} comentarios",
  empty: "Aún no hay comentarios.",
  showMore: "Mostrar más comentarios",
  expand: "Leer más",
  collapse: "Mostrar menos",
  write: "Escribir comentario",
  send: "Enviar comentario",
  editComment: "Editar comentario",
  edited: "editado",
} satisfies LocaleTranslation<typeof commentJa, "es-419">;
