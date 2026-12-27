import type { LocaleTranslation } from "@/shared/i18n";
import type { manageMilestonesJa } from "../ja";

export default {
  title: "Hitos",
  description:
    "Los puntos hacia los que avanza el proyecto, como un lanzamiento o una revisión. Agrega tareas a un hito para ver su avance en el resumen y en el diagrama de Gantt.",
  empty: "Aún no hay hitos. Agrega uno abajo.",
  name: "Nombre",
  due: "Fecha límite",
  tasks: "{{done}} de {{total}} tareas completadas",
  noTasks: "Sin tareas",
  add: "Agregar hito",
  newName: "Nuevo hito (p. ej., Lanzamiento beta)",
  remove: "Eliminar {{name}}",
  removeConfirm: "Presiona de nuevo para eliminar. Sus tareas se conservan, sin hito.",
  readOnly: "Los editores y administradores del proyecto pueden cambiar sus hitos.",
  errors: {
    milestone_name_required: "Escribe un nombre.",
    milestone_name_too_long: "Usa 120 caracteres como máximo.",
    milestone_name_taken: "Otro hito tiene este nombre.",
    milestone_due_invalid: "La fecha límite no es una fecha válida.",
    failed: "No se pudo guardar.",
  },
} satisfies LocaleTranslation<typeof manageMilestonesJa, "es-419">;
