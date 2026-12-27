import type { LocaleTranslation } from "@/shared/i18n";
import type { taskStatusesJa } from "../ja";

export default {
  title: "Estados",
  count_one: "{{count}} estado",
  count_many: "{{count}} estados",
  count: "{{count}} estados",
  name: "Nombre del estado",
  color: "Color del estado",
  position: "Posición",
  new: "Nuevo estado",
  done: "Completado",
  help: "Las columnas del tablero y los estados de las tareas, de izquierda a derecha en este orden. Las tareas en un estado marcado como completado cuentan como completadas en el progreso, y quedan fuera del filtro de abiertas y de las vencidas.",
  drag: "Arrastra para reordenar {{name}}",
  moveUp: "Subir {{name}}",
  moveDown: "Bajar {{name}}",
  add: "Añadir estado",
  errors: {
    nameTaken: "Otro estado tiene este nombre. Elige otro.",
    failed: "No se ha podido guardar el estado. Inténtalo de nuevo.",
  },
} satisfies LocaleTranslation<typeof taskStatusesJa, "es-ES">;
