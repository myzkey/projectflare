import type { LocaleTranslation } from "@/shared/i18n";
import type { onboardingJa } from "../ja";

export default {
  checklistTitle: "Primeros pasos",
  checklistProgress: "{{done}} de {{total}} completados",
  hideChecklist: "Ocultar",
  done: "Completado",
  sampleTitle: "Eliminar el proyecto de ejemplo",
  sampleHelp: "“{{name}}” está para que pruebes. Elimínalo junto con sus tareas y su wiki cuando ya no lo necesites.",
  removeSample: "Eliminar",
  removeSampleConfirm: "Esto elimina “{{name}}” con sus tareas, su wiki y sus archivos. No se puede deshacer.",
  removeSampleConfirmButton: "Eliminar",
  cancel: "Cancelar",
  sampleRemoved: "Se ha eliminado el proyecto de ejemplo.",
  projectTitle: "Crea tu primer proyecto",
  projectHelp: "Donde se reúne el trabajo de tu equipo. Basta con un nombre para empezar.",
  createProject: "Crear",
  inviteTitle: "Invita a tu equipo",
  inviteHelp:
    "Invita a personas por correo. Si no se puede enviar un correo, puedes compartir el enlace de invitación.",
  invite: "Invitar",
  updatesTitle: "Prepárate para las actualizaciones",
  updatesHelp:
    "Registra un deploy hook una vez y podrás instalar las nuevas versiones desde la pantalla de administración.",
  openUpdates: "Abrir configuración",
  welcomeTitle: "Te damos la bienvenida a {{workspace}}",
  welcomeHelp: "Tres lugares para empezar con el trabajo de tu equipo en ProjectFlare:",
  welcomeMyTasks: "Mis tareas: las tareas que tienes asignadas, primero las que vencen antes.",
  welcomeMentions:
    "Notificaciones: @menciones y asignaciones. Escribe “@nombre” en un comentario para avisar a alguien.",
  welcomeProfile: "Configuración personal: tu nombre visible y tu idioma.",
  openProfile: "Abrir la configuración personal",
  start: "Empezar",
} satisfies LocaleTranslation<typeof onboardingJa, "es-ES">;
