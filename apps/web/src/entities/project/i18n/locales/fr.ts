import type { LocaleTranslation } from "@/shared/i18n";
import type { projectJa } from "../ja";

export default {
  new: "Nouveau projet",
  details: "Informations",
  name: "Nom du projet",
  slug: "URL",
  slugHelp: "S’ouvre à l’adresse {{path}}.",
  slugRule:
    "Lettres minuscules, chiffres et traits d’union, 50 caractères au maximum, sans trait d’union au début ni à la fin.",
  slugTaken: "Un autre projet utilise déjà cette URL.",
  description: "Description",
  startsOn: "Date de début",
  dueOn: "Date de fin",
  members: "Membres",
  membersHelp: "Vous devenez administrateur de ce projet. Choisissez qui le rejoint avec vous, et leur rôle.",
  noOneElse: "Personne d’autre n’est encore dans l’organisation. Vous pourrez inviter des personnes plus tard.",
  workspaceRole: "{{role}} de l’organisation",
  adminEverywhere: "Administrateur de tous les projets",
  notAdded: "Non ajouté",
  create: "Créer le projet",
  created: "{{name}} a été créé.",
  adminsOnly: "Seuls les propriétaires et les administrateurs de l’organisation peuvent créer des projets.",
} satisfies LocaleTranslation<typeof projectJa, "fr">;
