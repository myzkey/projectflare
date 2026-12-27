import type { LocaleTranslation } from "@/shared/i18n";
import type { manageMilestonesJa } from "../ja";

export default {
  title: "Jalons",
  description:
    "Les étapes vers lesquelles le projet avance, comme une version ou une revue. Placez des tâches dans un jalon pour suivre son avancement dans la vue d’ensemble et le diagramme de Gantt.",
  empty: "Aucun jalon pour le moment. Ajoutez-en un ci-dessous.",
  name: "Nom",
  due: "Date d’échéance",
  tasks: "{{done}} tâches terminées sur {{total}}",
  noTasks: "Aucune tâche",
  add: "Ajouter un jalon",
  newName: "Nouveau jalon (p. ex. Version bêta)",
  remove: "Supprimer {{name}}",
  removeConfirm: "Appuyez de nouveau pour supprimer. Ses tâches restent, sans jalon.",
  readOnly: "Les éditeurs et les administrateurs du projet peuvent modifier ses jalons.",
  errors: {
    milestone_name_required: "Saisissez un nom.",
    milestone_name_too_long: "Utilisez 120 caractères au maximum.",
    milestone_name_taken: "Un autre jalon porte ce nom.",
    milestone_due_invalid: "La date d’échéance n’est pas une date valide.",
    failed: "Enregistrement impossible.",
  },
} satisfies LocaleTranslation<typeof manageMilestonesJa, "fr">;
