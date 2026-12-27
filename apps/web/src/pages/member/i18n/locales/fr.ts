import type { LocaleTranslation } from "@/shared/i18n";
import type { memberPageJa } from "../ja";

export default {
  back: "Retour aux membres de l’organisation",
  profile: "Profil",
  joined: "Membre depuis le {{date}}",
  openAccount: "Ouvrir les paramètres personnels",
  projects: "Projets",
  projectsHelp: "Les projets dont cette personne fait partie, parmi ceux que vous pouvez voir.",
  viaWorkspace: "En tant que {{role}} de l’organisation, cette personne est administrateur de tous les projets.",
  noProjects: "Ne fait partie d’aucun projet.",
  openTasks: "{{count}} tâches ouvertes assignées",
  openTasks_one: "{{count}} tâche ouverte assignée",
  openTasks_many: "{{count}} tâches ouvertes assignées",
  showTasks: "Afficher ses tâches",
  open: "Ouvrir",
  notFound: "Cette personne n’est pas membre de l’organisation.",
} satisfies LocaleTranslation<typeof memberPageJa, "fr">;
