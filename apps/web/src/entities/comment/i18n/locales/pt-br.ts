import type { LocaleTranslation } from "@/shared/i18n";
import type { commentJa } from "../ja";

export default {
  title: "Comentários",
  count: "{{count}} comentários",
  count_zero: "{{count}} comentários",
  count_one: "{{count}} comentário",
  count_many: "{{count}} comentários",
  empty: "Nenhum comentário ainda.",
  showMore: "Mostrar mais comentários",
  expand: "Ler mais",
  collapse: "Mostrar menos",
  write: "Escrever comentário",
  send: "Enviar comentário",
  editComment: "Editar comentário",
  edited: "editado",
} satisfies LocaleTranslation<typeof commentJa, "pt-BR">;
