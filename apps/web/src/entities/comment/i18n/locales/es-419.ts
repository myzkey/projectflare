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
  addReaction: "Agregar reacción",
  reactedBy: "{{names}} reaccionó con {{emoji}}",
  you: "Tú",
  reaction: {
    "+1": "Me gusta",
    "-1": "No me gusta",
    laugh: "Risa",
    hooray: "Hurra",
    confused: "Confundido",
    heart: "Corazón",
    rocket: "Cohete",
    eyes: "Ojos",
  },
} satisfies LocaleTranslation<typeof commentJa, "es-419">;
