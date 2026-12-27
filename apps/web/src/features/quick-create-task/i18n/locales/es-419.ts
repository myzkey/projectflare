import type { LocaleTranslation } from "@/shared/i18n";
import type { quickCreateTaskJa } from "../ja";

export default {
  title: "Creación rápida",
  taskTitle: "Título de la tarea",
  project: "Proyecto",
  details: "Responsable y fecha límite",
  keepOpen: "Agregar otra",
  create: "Agregar",
  openForm: "Abrir el formulario completo",
  created: "Se creó {{key}}",
  noProject: "No hay ningún proyecto en el que puedas agregar tareas.",
} satisfies LocaleTranslation<typeof quickCreateTaskJa, "es-419">;
