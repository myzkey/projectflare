import type { LocaleTranslation } from "@/shared/i18n";
import type { manageCategoriesJa } from "../ja";

export default {
  title: "Categorías",
  description:
    "Organiza las tareas por tipo de trabajo, como diseño, desarrollo o documentación. Elige una categoría al crear o editar una tarea.",
  empty: "Aún no hay categorías. Agrega una abajo.",
  name: "Nombre",
  color: "Color",
  tasks: "{{count}} tareas",
  tasks_one: "{{count}} tarea",
  tasks_many: "{{count}} tareas",
  noTasks: "Sin tareas",
  add: "Agregar categoría",
  newName: "Nueva categoría (p. ej., Diseño)",
  remove: "Eliminar {{name}}",
  removeConfirm: "Presiona de nuevo para eliminar. Sus tareas se conservan, sin categoría.",
  readOnly: "Los editores y administradores del proyecto pueden cambiar sus categorías.",
  errors: {
    category_name_required: "Escribe un nombre.",
    category_name_too_long: "Usa 60 caracteres como máximo.",
    category_name_taken: "Otra categoría tiene este nombre.",
    category_color_invalid: "El color no es válido.",
    failed: "No se pudo guardar.",
  },
} satisfies LocaleTranslation<typeof manageCategoriesJa, "es-419">;
