import type { LocaleTranslation } from "@/shared/i18n";
import type { projectMembersJa } from "../ja";

export default {
  title: "Membres du projet",
  help: "Les propriétaires et les administrateurs de l’organisation sont administrateurs de tous les projets.",
  workspaceAdmin: "{{role}} de l’organisation",
  add: "Ajouter des membres",
  notInOrganization:
    "Les personnes qui ne font pas encore partie de l’organisation peuvent être ajoutées une fois invitées.",
  askAdmin:
    "Pour ajouter une personne qui ne fait pas encore partie de l’organisation, demandez à un administrateur de l’organisation de l’inviter.",
  inviteToOrganization: "Inviter dans l’organisation",
  person: "Personne à ajouter",
  addButton: "Ajouter",
  noOneToAdd: "Tous les membres de l’organisation font déjà partie de ce projet.",
  added: "{{name}} a été ajouté.",
  removeConfirm: "Retirer {{name}} de ce projet ?",
  removeHint: "Retirer {{name}} de ce projet (la personne reste dans l’organisation)",
  removed: "{{name}} a été retiré du projet.",
  roles: "Ce que chaque rôle peut faire",
} satisfies LocaleTranslation<typeof projectMembersJa, "fr">;
