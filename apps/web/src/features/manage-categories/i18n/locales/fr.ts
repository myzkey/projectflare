import type { LocaleTranslation } from "@/shared/i18n";
import type { manageCategoriesJa } from "../ja";

export default {
  title: "Catégories",
  description:
    "Classez les tâches par type de travail, comme la conception, le développement ou la documentation. Choisissez une catégorie lors de la création ou de la modification d’une tâche.",
  empty: "Aucune catégorie pour le moment. Ajoutez-en une ci-dessous.",
  name: "Nom",
  color: "Couleur",
  tasks: "{{count}} tâches",
  tasks_one: "{{count}} tâche",
  tasks_many: "{{count}} tâches",
  noTasks: "Aucune tâche",
  add: "Ajouter une catégorie",
  newName: "Nouvelle catégorie (p. ex. Conception)",
  remove: "Supprimer {{name}}",
  removeConfirm: "Appuyez de nouveau pour supprimer. Ses tâches restent, sans catégorie.",
  readOnly: "Les éditeurs et les administrateurs du projet peuvent modifier ses catégories.",
  errors: {
    category_name_required: "Saisissez un nom.",
    category_name_too_long: "Utilisez 60 caractères au maximum.",
    category_name_taken: "Une autre catégorie porte ce nom.",
    category_color_invalid: "La couleur n’est pas valide.",
    failed: "Enregistrement impossible.",
  },
} satisfies LocaleTranslation<typeof manageCategoriesJa, "fr">;
