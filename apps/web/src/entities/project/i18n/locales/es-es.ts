import type { LocaleTranslation } from "@/shared/i18n";
import type { projectJa } from "../ja";

export default {
  new: "Nuevo proyecto",
  details: "Detalles",
  name: "Nombre del proyecto",
  slug: "URL",
  slugHelp: "Se abre en {{path}}.",
  slugRule: "Letras minúsculas, dígitos y guiones, hasta 50 caracteres, sin empezar ni terminar con guion.",
  slugTaken: "Otro proyecto ya usa esta URL.",
  description: "Descripción",
  startsOn: "Fecha de inicio",
  dueOn: "Fecha de fin",
  members: "Miembros",
  membersHelp: "Serás el administrador de este proyecto. Elige quién se une contigo y con qué rol.",
  noOneElse: "Aún no hay nadie más en la organización. Puedes invitar a personas más tarde.",
  workspaceRole: "{{role}} de la organización",
  adminEverywhere: "Administrador de todos los proyectos",
  notAdded: "No añadido",
  create: "Crear proyecto",
  created: "Se ha creado {{name}}.",
  adminsOnly: "Solo los propietarios y administradores de la organización pueden crear proyectos.",
} satisfies LocaleTranslation<typeof projectJa, "es-ES">;
