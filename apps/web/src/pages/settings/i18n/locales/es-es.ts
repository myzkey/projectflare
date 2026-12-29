import type { LocaleTranslation } from "@/shared/i18n";
import type { settingsJa } from "../ja";

export default {
  tabs: {
    general: "General",
    members: "Miembros",
    invitations: "Invitaciones",
    system: "Sistema",
    emoji: "Sellos",
  },
  general: "Organización",
  name: "Nombre de la organización",
  saved: "Organización guardada.",
  members: "Miembros de la organización",
  membersHelp:
    "Los propietarios y administradores gestionan todos los proyectos. Los miembros solo ven los proyectos a los que se los añade en Miembros de cada proyecto.",
  removeConfirm: "¿Quitar a {{name}} de la organización? También saldrá de todos los proyectos.",
  removed: "Se ha quitado a {{name}} de la organización.",
  invitations: "Invitaciones pendientes",
  noInvitations: "No hay invitaciones pendientes.",
  invitedBy: "Invitado por {{name}}",
  expires: "Válida hasta el {{date}}",
  project: "Proyecto: {{name}} ({{role}})",
  resend: "Reenviar",
  resent: "Se ha vuelto a enviar la invitación.",
  resentLink: "No se ha enviado ningún correo. Se ha copiado un enlace nuevo.",
  revoke: "Revocar",
  revoked: "Invitación revocada.",
  readOnly: "Solo los propietarios y administradores pueden cambiar la configuración de la organización.",
} satisfies LocaleTranslation<typeof settingsJa, "es-ES">;
