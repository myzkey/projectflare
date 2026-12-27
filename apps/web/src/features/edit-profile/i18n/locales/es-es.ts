import type { LocaleTranslation } from "@/shared/i18n";
import type { editProfileJa } from "../ja";

export default {
  title: "Perfil",
  name: "Nombre visible",
  nameHint: "Se muestra en las tareas que tienes asignadas, en tus comentarios y en las listas de miembros.",
  email: "Correo electrónico",
  emailHint: "El correo con el que has iniciado sesión mediante Cloudflare Access. No se puede cambiar aquí.",
  saved: "Perfil guardado.",
  invalidName: "Escribe un nombre visible de 1 a 80 caracteres.",
} satisfies LocaleTranslation<typeof editProfileJa, "es-ES">;
