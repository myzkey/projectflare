import type { LocaleTranslation } from "@/shared/i18n";
import type { ganttJa } from "../ja";

export default {
  title: "Diagrama de Gantt",
  scale: {
    label: "Escala",
    day: "Día",
    week: "Semana",
    month: "Mes",
  },
  today: "Hoy",
  fitAll: "Ajustar todo",
  fitAllHint: "Cambiar a la escala que muestra todas las tareas programadas",
  showToday: "Ir a hoy",
  showUndated: "Mostrar sin fechas",
  undated: "Sin fechas",
  empty: "Aún no hay tareas programadas. Define una fecha de inicio o una fecha límite para ver una tarea aquí.",
  datedCount: "Programadas: {{dated}} / {{total}}",
  dragHint: "Arrastra una barra para moverla, o sus extremos para cambiar la fecha de inicio o la fecha límite.",
  dependencies: "Dependencias",
  columns: {
    task: "Tarea",
    start: "Inicio",
    due: "Fecha límite",
  },
  legend: "Leyenda",
  weekend: "Fin de semana",
  previous: "Fechas anteriores",
  next: "Fechas posteriores",
  landscape: "Gira a horizontal para ver más fechas",
} satisfies LocaleTranslation<typeof ganttJa, "es-419">;
