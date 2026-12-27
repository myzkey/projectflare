import type { LocaleTranslation } from "@/shared/i18n";
import type { taskListJa } from "../ja";

export default {
  search: "Buscar tareas",
  searchPlaceholder: "Buscar en este proyecto",
  noMatches: "Ninguna tarea coincide.",
  notSet: "Sin definir",
  unassigned: "Sin asignar",
  previousMonth: "Mes anterior",
  nextMonth: "Mes siguiente",
  previousWeek: "Semana anterior",
  nextWeek: "Semana siguiente",
  today: "Hoy",
  calendarRange: "Período",
  month: "Mes",
  week: "Semana",
  moreTasks: "{{count}} más",
  openDay: "Ver la lista de tareas del {{date}} ({{count}})",
  noTasksOnDay: "No hay tareas este día.",
  noTasksThisMonth: "Ninguna tarea vence ni empieza este mes.",
  noTasksThisWeek: "Ninguna tarea vence ni empieza esta semana.",
  undatedHidden: "No se muestran {{count}} tareas sin fecha límite ni fecha de inicio.",
  undatedHidden_one: "No se muestra {{count}} tarea sin fecha límite ni fecha de inicio.",
  undatedHidden_many: "No se muestran {{count}} tareas sin fecha límite ni fecha de inicio.",
} satisfies LocaleTranslation<typeof taskListJa, "es-419">;
