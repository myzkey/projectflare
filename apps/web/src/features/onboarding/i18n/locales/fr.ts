import type { LocaleTranslation } from "@/shared/i18n";
import type { onboardingJa } from "../ja";

export default {
  checklistTitle: "Premiers pas",
  checklistProgress: "{{done}} sur {{total}} terminées",
  hideChecklist: "Masquer",
  done: "Terminé",
  sampleTitle: "Supprimer le projet d’exemple",
  sampleHelp:
    "« {{name}} » sert à faire des essais. Supprimez-le avec ses tâches et son wiki quand vous n’en avez plus besoin.",
  removeSample: "Supprimer",
  removeSampleConfirm:
    "Cette action supprime « {{name}} » avec ses tâches, son wiki et ses fichiers. Elle est irréversible.",
  removeSampleConfirmButton: "Supprimer",
  cancel: "Annuler",
  sampleRemoved: "Le projet d’exemple a été supprimé.",
  projectTitle: "Créer votre premier projet",
  projectHelp: "L’endroit où se rassemble le travail de votre équipe. Un nom suffit pour commencer.",
  createProject: "Créer",
  inviteTitle: "Inviter votre équipe",
  inviteHelp:
    "Invitez des personnes par e-mail. Si un e-mail ne peut pas être envoyé, vous pouvez partager le lien d’invitation à la place.",
  invite: "Inviter",
  updatesTitle: "Préparer les mises à jour",
  updatesHelp:
    "Enregistrez un deploy hook une seule fois, et les nouvelles versions pourront être installées depuis l’écran d’administration.",
  openUpdates: "Ouvrir les paramètres",
  welcomeTitle: "Bienvenue dans {{workspace}}",
  welcomeHelp: "Trois endroits pour commencer le travail de votre équipe dans ProjectFlare :",
  welcomeMyTasks: "Mes tâches : les tâches qui vous sont assignées, les échéances les plus proches en premier.",
  welcomeMentions:
    "Notifications : @mentions et assignations. Écrivez « @nom » dans un commentaire pour prévenir quelqu’un.",
  welcomeProfile: "Paramètres personnels : votre nom affiché et votre langue.",
  openProfile: "Ouvrir les paramètres personnels",
  start: "Commencer",
} satisfies LocaleTranslation<typeof onboardingJa, "fr">;
