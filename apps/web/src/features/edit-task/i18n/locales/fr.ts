import type { LocaleTranslation } from "@/shared/i18n";
import type { editTaskJa } from "../ja";

export default {
  newTask: "Nouvelle tâche",
  editTask: "Modifier la tâche",
  create: "Ajouter une tâche",
  taskTitle: "Titre de la tâche",
  dueBeforeStart: "La date d’échéance doit être identique ou postérieure à la date de début.",
  copySuffix: " (copie)",
  draftFound: "Vous avez une saisie non enregistrée du {{date}}.",
  draftFoundConflict:
    "Vous avez une saisie non enregistrée du {{date}}. La tâche a été modifiée par quelqu’un d’autre depuis.",
  restoreDraft: "Restaurer la saisie",
  discardDraft: "Abandonner",
  template: "Modèle",
  noTemplate: "Aucun",
  replaceWithTemplate: "Remplacer votre saisie par les valeurs du modèle ?",
  replace: "Remplacer",
} satisfies LocaleTranslation<typeof editTaskJa, "fr">;
