import type { LocaleTranslation } from "@/shared/i18n";
import type { announcementsJa } from "../ja";

export default {
  help: "Les annonces des administrateurs de votre organisation, et les mises à jour de ProjectFlare.",
  list: "Annonces",
  empty: "Aucune annonce pour le moment.",
  unread: "Non lues",
  justNow: "À l’instant",
  markRead: "Marquer comme lue",
  markAllRead: "Tout marquer comme lu",
  releaseTitle: "ProjectFlare a été mis à jour vers {{tag}}",
  releaseAvailableTitle: "ProjectFlare {{tag}} est disponible",
  releaseAvailableHelp: "Mettez à jour depuis l’onglet Système des paramètres de l’organisation.",
  openUpdates: "Ouvrir les mises à jour",
  releaseNotes: "Notes de version",
  system: "ProjectFlare",
  compose: "Rédiger une annonce",
  composeTitle: "Rédiger une annonce",
  composeHelp: "Tous les membres de l’organisation la reçoivent dans Annonces.",
  title: "Titre",
  titlePlaceholder: "p. ex. Maintenance le soir du 28 décembre",
  body: "Détails (facultatif)",
  post: "Publier",
  cancel: "Annuler",
  delete: "Supprimer",
  deleteConfirm: "Supprimer cette annonce ?",
  failed: "Enregistrement impossible : {{message}}",
} satisfies LocaleTranslation<typeof announcementsJa, "fr">;
