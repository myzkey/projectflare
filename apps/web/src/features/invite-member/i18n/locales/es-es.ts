import type { LocaleTranslation } from "@/shared/i18n";
import type { inviteMemberJa } from "../ja";

export default {
  open: "Invitar miembro",
  title: "Invitar a la organización",
  project: "Proyecto al que se une (opcional)",
  noProject: "Ninguno (solo la organización)",
  email: "Correo electrónico a invitar",
  send: "Enviar invitación",
  sent: "Se ha enviado la invitación a {{email}}.",
  added: "Se ha añadido a {{email}} al proyecto.",
  notSent: "No se ha enviado ningún correo. Envía este enlace a {{email}} (válido hasta el {{date}}).",
  link: "Enlace de invitación",
  copy: "Copiar",
  copied: "Enlace de invitación copiado.",
  hint: "Las personas invitadas se unen al iniciar sesión con este correo. Antes, tu política de Cloudflare Access debe permitir que esta dirección (o su dominio) inicie sesión.",
  accessGuide: "Cómo permitirles el acceso en Access",
} satisfies LocaleTranslation<typeof inviteMemberJa, "es-ES">;
