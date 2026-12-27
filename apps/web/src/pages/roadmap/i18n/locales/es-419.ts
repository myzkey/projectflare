import type { LocaleTranslation } from "@/shared/i18n";
import type { roadmapJa } from "../ja";

export default {
  title: "Hoja de ruta",
  expandAll: "Expandir todo",
  collapseAll: "Contraer todo",
  projectCount: "{{count}} proyectos",
  projectCount_one: "{{count}} proyecto",
  projectCount_many: "{{count}} proyectos",
  noProjects: "No hay proyectos para mostrar.",
  truncated: "Algunas tareas no se muestran porque hay demasiadas.",
  unscheduled: "Sin fechas",
  archivedCount: "{{count}} archivadas",
  archivedCount_one: "{{count}} archivada",
  archivedCount_many: "{{count}} archivadas",
  columns: {
    project: "Proyecto",
    state: "Estado",
    progress: "Progreso",
  },
  state: {
    done: "Completado",
    late: "Atrasado",
    atRisk: "En riesgo",
    notStarted: "Sin empezar",
    onTrack: "En tiempo",
  },
  legend: {
    label: "Leyenda",
    progress: "Progreso",
    milestone: "Hito",
  },
} satisfies LocaleTranslation<typeof roadmapJa, "es-419">;
