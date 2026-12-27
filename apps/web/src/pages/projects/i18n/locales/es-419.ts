import type { LocaleTranslation } from "@/shared/i18n";
import type { projectsPageJa } from "../ja";

export default {
  roadmap: "Hoja de ruta",
  roadmapDescription: "Fechas e hitos de {{count}} proyectos",
  roadmapDescription_one: "Fechas e hitos de {{count}} proyecto",
  roadmapDescription_many: "Fechas e hitos de {{count}} proyectos",
  all: "Todos los proyectos",
  open: "{{count}} abiertas",
  open_one: "{{count}} abierta",
  behind: "Con retraso",
  onTrack: "En tiempo",
  arrange: "Reordenar",
  doneArranging: "Listo",
  moveUp: "Subir",
  moveDown: "Bajar",
  resetOrder: "Restablecer el orden predeterminado",
  empty: "Aún no hay proyectos.",
} satisfies LocaleTranslation<typeof projectsPageJa, "es-419">;
