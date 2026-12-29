import type { LocaleTranslation } from "@/shared/i18n";
import type { commentJa } from "../ja";

export default {
  expand: "Leer más",
  collapse: "Mostrar menos",
  write: "Escribir comentario",
  send: "Enviar comentario",
  editComment: "Editar comentario",
  edited: "editado",
  reactions: "Reacciones",
  addReaction: "Añadir reacción",
  searchEmoji: "Buscar emoji",
  emojiLoading: "Cargando emojis…",
  noEmojiFound: "No se han encontrado emojis",
  emojiSearchFailed: "No se han podido cargar los emojis",
  reactedBy: "{{names}} ha reaccionado con {{emoji}}",
  you: "Tú",
  reaction: {
    "+1": "Me gusta",
    "-1": "No me gusta",
    laugh: "Risa",
    hooray: "Hurra",
    confused: "Confuso",
    heart: "Corazón",
    rocket: "Cohete",
    eyes: "Ojos",
  },
} satisfies LocaleTranslation<typeof commentJa, "es-ES">;
