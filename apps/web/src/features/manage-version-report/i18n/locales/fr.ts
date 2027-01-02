import type { LocaleTranslation } from "@/shared/i18n";
import type { manageVersionReportJa } from "../ja";

export default {
  title: "Rapport de version",
  help: "Facultatif. Indique au mainteneur de ProjectFlare quelle version cette installation exécute, pour planifier le support et les correctifs de sécurité. Rien n’est envoyé tant qu’un administrateur ne l’a pas activé. Ce réglage est distinct de la vérification des mises à jour.",
  notAvailable:
    "Seuls les propriétaires et les administrateurs de l’organisation configurée en premier peuvent consulter ce réglage.",
  managed:
    "Votre fournisseur exploite cette installation et connaît déjà sa version. Aucun rapport de version n’est envoyé d’ici.",
  loadFailed: "Impossible de charger les réglages du rapport de version. Rechargez la page pour réessayer.",
  switchLabel: "Envoyer le rapport de version",
  stateOn: "Activé. Un rapport est envoyé environ une fois par jour.",
  stateBlocked: "Activé, mais rien n’est envoyé pour le moment.",
  stateOff: "Désactivé. Rien n’est envoyé.",
  stateUnchosen: "Personne n’a encore choisi : le rapport est donc désactivé. Rien n’est envoyé.",
  blocked: {
    forcedOff:
      "Cette installation force la désactivation du rapport avec la variable VERSION_REPORT. Rien n’est envoyé, et il ne peut pas être activé ici.",
    noDestination:
      "Aucune destination n’est configurée (variable VERSION_REPORT_URL) : rien ne peut être envoyé. Le rapport ne pourra être activé qu’une fois la destination définie.",
    invalidDestination:
      "La destination indiquée dans VERSION_REPORT_URL n’est pas une simple adresse https : rien n’est envoyé et le rapport ne peut pas être activé.",
    build:
      "Ce déploiement n’a pas d’identifiant de build officiel (12 caractères hexadécimaux) : rien n’est envoyé et le rapport ne peut pas être activé. Déployez avec le script de déploiement officiel.",
    unreportable:
      "Le champ {{field}} de ce déploiement n’a pas une forme que le rapport peut transmettre : rien n’est envoyé et le rapport ne peut pas être activé.",
  },
  whatLabel: "Ce qui est envoyé",
  whatValue:
    "Uniquement les six champs affichés ci-dessous. Aucun nom, adresse e-mail, URL, décompte, ni contenu de tâche ou de wiki.",
  destinationLabel: "Destination",
  destinationNone: "Non configurée",
  frequencyLabel: "Fréquence",
  frequencyValue: "Environ une fois toutes les 24 heures",
  retentionLabel: "Durée de conservation",
  retentionValue:
    "Supprimé 60 jours après le dernier rapport. La base de données du destinataire peut encore restaurer un enregistrement supprimé pendant 30 jours de plus au maximum.",
  stopLabel: "Comment arrêter",
  stopValue:
    "Désactivez-le ici à tout moment : plus rien n’est envoyé dès cet instant. Définir la variable VERSION_REPORT sur off l’arrête aussi.",
  payloadLabel: "Ce que cette installation envoie",
  idPlaceholder: "identifiant aléatoire, créé à l’activation",
  idLabel: "Identifiant de l’instance",
  idHelp:
    "Un identifiant aléatoire, qui n’est tiré d’aucune information sur vous, votre organisation ou votre serveur. Il reste le même si vous désactivez puis réactivez le rapport.",
  newId: "Créer un nouvel identifiant",
  newIdDone: "Un nouvel identifiant a été créé.",
  lastLabel: "Dernière tentative",
  nextLabel: "Prochain rapport",
  result: {
    sent: "Reçu",
    rejected: "Refusé par le destinataire",
    redirected: "Non envoyé : la destination a répondu par une redirection",
    rateLimited: "Le destinataire a demandé d’attendre",
    unavailable: "Le destinataire n’était pas disponible",
    unreachable: "Le destinataire n’a pas pu être joint",
  },
  turnedOn: "Le rapport de version est activé.",
  turnedOff: "Le rapport de version est désactivé. Plus rien n’est envoyé.",
  saveFailed: "Impossible d’enregistrer. Réessayez.",
  details: "Détails dans la documentation",
  onboardingTitle: "Partager la version utilisée ?",
  onboardingHelp:
    "ProjectFlare peut indiquer à son mainteneur quelle version cette installation exécute. C’est facultatif et cela reste désactivé tant que vous ne choisissez pas d’envoyer. Vous pouvez modifier ce choix à tout moment dans Paramètres → Système.",
  choiceLabel: "Rapport de version",
  choiceSend: "Envoyer le rapport de version",
  choiceKeepOff: "Ne pas envoyer",
} satisfies LocaleTranslation<typeof manageVersionReportJa, "fr">;
