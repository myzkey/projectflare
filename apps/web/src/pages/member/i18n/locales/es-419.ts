import type { LocaleTranslation } from "@/shared/i18n";
import type { memberPageJa } from "../ja";

export default {
  back: "Volver a los miembros de la organización",
  profile: "Perfil",
  joined: "Se unió el {{date}}",
  openAccount: "Abrir la configuración personal",
  projects: "Proyectos",
  projectsHelp: "Los proyectos en los que participa, entre los que puedes ver.",
  viaWorkspace: "Como {{role}} de la organización, es administrador de todos los proyectos.",
  noProjects: "No participa en ningún proyecto.",
  openTasks: "{{count}} tareas abiertas asignadas",
  openTasks_one: "{{count}} tarea abierta asignada",
  openTasks_many: "{{count}} tareas abiertas asignadas",
  showTasks: "Ver sus tareas",
  open: "Abrir",
  notFound: "Esta persona no es miembro de la organización.",
} satisfies LocaleTranslation<typeof memberPageJa, "es-419">;
