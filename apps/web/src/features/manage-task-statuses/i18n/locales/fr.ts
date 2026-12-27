import type { LocaleTranslation } from "@/shared/i18n";
import type { taskStatusesJa } from "../ja";

export default {
  title: "Statuts",
  count: "{{count}} statuts",
  count_one: "{{count}} statut",
  count_many: "{{count}} statuts",
  name: "Nom du statut",
  color: "Couleur du statut",
  position: "Position",
  new: "Nouveau statut",
  done: "Terminé",
  help: "Les colonnes du tableau et les états des tâches, de gauche à droite dans cet ordre. Les tâches dont le statut est marqué comme terminé comptent comme terminées dans l’avancement, et sont exclues du filtre des tâches ouvertes et des tâches en retard.",
  drag: "Faire glisser pour réordonner {{name}}",
  moveUp: "Monter {{name}}",
  moveDown: "Descendre {{name}}",
  add: "Ajouter un statut",
  errors: {
    nameTaken: "Un autre statut porte ce nom. Choisissez-en un autre.",
    failed: "Le statut n’a pas pu être enregistré. Veuillez réessayer.",
  },
} satisfies LocaleTranslation<typeof taskStatusesJa, "fr">;
