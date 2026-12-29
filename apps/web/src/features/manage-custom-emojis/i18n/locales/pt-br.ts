import type { LocaleTranslation } from "@/shared/i18n";
import type { customEmojiJa } from "../ja";

export default {
  title: "Selos",
  help: "Emojis próprios da sua organização, para reagir a comentários. Qualquer membro pode adicionar; quem adicionou ou um administrador pode excluir.",
  name: "Nome",
  nameHelp: "Letras minúsculas, números, - e _ (até 32). Deixe em branco para usar o nome do arquivo.",
  upload: "Enviar imagem",
  fileHint: "PNG, GIF, WebP ou JPEG, até 256 KB",
  empty: "Nenhum selo ainda.",
  addedBy: "Adicionado por {{name}} em {{date}}",
  delete: "Excluir",
  deleteConfirm: "Excluir {{name}}? As reações com ele também serão removidas.",
  added: "{{name}} adicionado",
  deleted: "{{name}} excluído",
} satisfies LocaleTranslation<typeof customEmojiJa, "pt-BR">;
