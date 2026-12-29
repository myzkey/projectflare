import type { LocaleTranslation } from "@/shared/i18n";
import type { memberJa } from "../ja";

export default {
  unassigned: "Sin asignar",
  workspaceRole: {
    owner: "Propietario",
    admin: "Administrador",
    member: "Miembro",
  },
  projectRole: {
    admin: "Administrador",
    editor: "Editor",
    viewer: "Lector",
  },
  projectRoleHelp: {
    admin: "Gestiona la configuración, los miembros, los estados y las integraciones del proyecto, y lo exporta.",
    editor: "Crea y edita tareas, comentarios y páginas wiki.",
    viewer: "Solo puede ver.",
  },
  you: "Tú",
  role: "Rol",
  projectRoleLabel: "Rol en el proyecto",
  remove: "Quitar",
  error: {
    forbidden: "No tienes permiso para hacer esto.",
    owner_required: "Solo los propietarios pueden añadir o cambiar propietarios.",
    last_owner: "La organización necesita al menos un propietario.",
    already_member: "Esta persona ya está en la organización.",
    invalid_email: "Escribe un correo electrónico válido.",
    invitation_email_mismatch: "Inicia sesión con el correo que ha recibido la invitación.",
    invitation_not_found: "No se ha encontrado la invitación o ha caducado.",
  },
  mention: {
    label: "Personas",
    empty: "No hay personas que coincidan",
  },
} satisfies LocaleTranslation<typeof memberJa, "es-ES">;
