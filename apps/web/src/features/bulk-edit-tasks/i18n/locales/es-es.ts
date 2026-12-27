import type { LocaleTranslation } from "@/shared/i18n";
import type { bulkEditTasksJa } from "../ja";

export default {
  select: "Seleccionar “{{title}}”",
  selectAll: "Seleccionar todas las tareas mostradas",
  bar: "Cambiar las tareas seleccionadas",
  selected: "{{count}} seleccionadas",
  clear: "Borrar la selección",
  status: "Estado",
  priority: "Prioridad",
  assignee: "Responsable",
  due: "Fecha límite",
  choose: "Cambiar…",
  updated: "Se han actualizado {{count}} tareas",
} satisfies LocaleTranslation<typeof bulkEditTasksJa, "es-ES">;
