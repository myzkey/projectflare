import type { LocaleTranslation } from "@/shared/i18n";
import type { commandPaletteJa } from "../ja";

export default {
  label: "Buscar o ir a",
  placeholder: "Buscar proyectos, tareas y páginas",
  empty: "No hay coincidencias",
  pages: "Páginas",
  projects: "Proyectos",
  tasks: "Tareas",
  myTasks: "Mis tareas",
  roadmap: "Hoja de ruta",
  inbox: "Bandeja de entrada",
  settings: "Configuración de la organización",
  account: "Cuenta",
  newTask: "Nueva tarea",
} satisfies LocaleTranslation<typeof commandPaletteJa, "es-419">;
