import type { LocaleTranslation } from "@/shared/i18n";
import type { editTaskJa } from "../ja";

export default {
  newTask: "Nueva tarea",
  editTask: "Editar tarea",
  create: "Añadir tarea",
  taskTitle: "Título de la tarea",
  dueBeforeStart: "La fecha límite debe ser igual o posterior a la fecha de inicio.",
  copySuffix: " (copia)",
  draftFound: "Tienes datos sin guardar del {{date}}.",
  draftFoundConflict: "Tienes datos sin guardar del {{date}}. Desde entonces, otra persona ha cambiado la tarea.",
  restoreDraft: "Restaurar datos",
  discardDraft: "Descartar",
  template: "Plantilla",
  noTemplate: "Ninguna",
  replaceWithTemplate: "¿Reemplazar lo que has escrito con los valores de la plantilla?",
  replace: "Reemplazar",
} satisfies LocaleTranslation<typeof editTaskJa, "es-ES">;
