import type { LocaleTranslation } from "@/shared/i18n";
import type { projectMembersJa } from "../ja";

export default {
  title: "Miembros del proyecto",
  help: "Los propietarios y administradores de la organización son administradores de todos los proyectos.",
  workspaceAdmin: "{{role}} de la organización",
  add: "Agregar miembros",
  notInOrganization: "Las personas que aún no están en la organización se pueden agregar una vez que se las invite.",
  askAdmin:
    "Para agregar a alguien que aún no está en la organización, pide a un administrador de la organización que lo invite.",
  inviteToOrganization: "Invitar a la organización",
  person: "Persona a agregar",
  addButton: "Agregar",
  noOneToAdd: "Todos los miembros de la organización ya están en este proyecto.",
  added: "Se agregó a {{name}}.",
  removeConfirm: "¿Quitar a {{name}} de este proyecto?",
  removeHint: "Quitar a {{name}} de este proyecto (sigue en la organización)",
  removed: "Se quitó a {{name}} del proyecto.",
  roles: "Qué puede hacer cada rol",
} satisfies LocaleTranslation<typeof projectMembersJa, "es-419">;
