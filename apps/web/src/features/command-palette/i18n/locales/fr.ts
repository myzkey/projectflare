import type { LocaleTranslation } from "@/shared/i18n";
import type { commandPaletteJa } from "../ja";

export default {
  label: "Rechercher ou aller à",
  placeholder: "Rechercher des projets, des tâches et des pages",
  empty: "Aucun résultat",
  pages: "Pages",
  projects: "Projets",
  tasks: "Tâches",
  myTasks: "Mes tâches",
  roadmap: "Feuille de route",
  inbox: "Boîte de réception",
  settings: "Paramètres de l’organisation",
  account: "Compte",
  newTask: "Nouvelle tâche",
} satisfies LocaleTranslation<typeof commandPaletteJa, "fr">;
