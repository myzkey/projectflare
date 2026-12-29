import type { LocaleTranslation } from "@/shared/i18n";
import type { taskStatusesJa } from "../ja";

export default {
  title: "Estados",
  name: "Nombre del estado",
  color: "Color del estado",
  new: "Nuevo estado",
  done: "Completado",
  review: "Revisión",
  help: "Las columnas del tablero y los estados de las tareas, de izquierda a derecha en este orden. Las tareas en un estado marcado como completado cuentan como completadas en el progreso, y quedan fuera del filtro de abiertas y de las vencidas. Las tareas en un estado marcado como revisión son las que muestra el filtro de revisión.",
  drag: "Arrastra para reordenar {{name}}",
  moveUp: "Subir {{name}}",
  moveDown: "Bajar {{name}}",
  add: "Añadir estado",
  errors: {
    nameTaken: "Otro estado tiene este nombre. Elige otro.",
    failed: "No se ha podido guardar el estado. Inténtalo de nuevo.",
  },
} satisfies LocaleTranslation<typeof taskStatusesJa, "es-ES">;
