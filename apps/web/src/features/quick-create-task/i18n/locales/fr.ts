import type { LocaleTranslation } from "@/shared/i18n";
import type { quickCreateTaskJa } from "../ja";

export default {
  title: "Ajout rapide",
  taskTitle: "Titre de la tâche",
  project: "Projet",
  details: "Responsable et date d’échéance",
  keepOpen: "En ajouter une autre",
  create: "Ajouter",
  openForm: "Ouvrir le formulaire complet",
  created: "{{key}} créée",
  noProject: "Aucun projet ne vous permet d’ajouter des tâches.",
} satisfies LocaleTranslation<typeof quickCreateTaskJa, "fr">;
