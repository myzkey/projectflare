import type { LocaleTranslation } from "@/shared/i18n";
import type { commentJa } from "../ja";

export default {
  expand: "Ler mais",
  collapse: "Mostrar menos",
  write: "Escrever comentário",
  send: "Enviar comentário",
  editComment: "Editar comentário",
  edited: "editado",
  reactions: "Reações",
  addReaction: "Adicionar reação",
  searchEmoji: "Pesquisar emoji",
  emojiLoading: "Carregando emojis…",
  noEmojiFound: "Nenhum emoji encontrado",
  emojiSearchFailed: "Não foi possível carregar os emojis",
  reactedBy: "{{names}} reagiu com {{emoji}}",
  you: "Você",
  reaction: {
    "+1": "Joinha",
    "-1": "Não curti",
    laugh: "Risada",
    hooray: "Viva",
    confused: "Confuso",
    heart: "Coração",
    rocket: "Foguete",
    eyes: "Olhos",
  },
} satisfies LocaleTranslation<typeof commentJa, "pt-BR">;
