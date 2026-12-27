import type { LocaleTranslation } from "@/shared/i18n";
import type { taskJa } from "../ja";

export default {
  status: {
    todo: "Pendiente",
    in_progress: "En curso",
    review: "Revisión",
    done: "Hecho",
    archived: "Archivado",
  },
  priority: {
    low: "baja",
    medium: "media",
    high: "alta",
    urgent: "urgente",
  },
  filter: {
    open: "Abiertas",
    review: "Revisión",
    done: "Hechas",
    overdue: "Vencidas",
  },
  tasks: "Tareas",
  count: "{{count}} tareas",
  field: {
    assignee: "Responsable",
    category: "Categoría",
    milestone: "Hito",
    parent: "Tarea principal",
    tags: "Etiquetas",
    description: "Descripción",
  },
  noDescription: "Sin descripción",
  empty: "Sin tareas",
  noParent: "Sin tarea principal",
} satisfies LocaleTranslation<typeof taskJa, "es-ES">;
