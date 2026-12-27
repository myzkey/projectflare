import type { LocaleTranslation } from "@/shared/i18n";
import type { quickCreateTaskJa } from "../ja";

export default {
  title: "Creación rápida",
  taskTitle: "Título de la tarea",
  project: "Proyecto",
  details: "Responsable y fecha límite",
  keepOpen: "Añadir otra",
  create: "Añadir",
  openForm: "Abrir el formulario completo",
  created: "Se ha creado {{key}}",
  noProject: "No hay ningún proyecto en el que puedas añadir tareas.",
} satisfies LocaleTranslation<typeof quickCreateTaskJa, "es-ES">;
