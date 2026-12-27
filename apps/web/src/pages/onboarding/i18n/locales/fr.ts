import type { LocaleTranslation } from "@/shared/i18n";
import type { onboardingPageJa } from "../ja";

export default {
  progress: "Étape {{step}} sur {{total}}",
  organizationTitle: "Bienvenue dans ProjectFlare",
  organizationHelp:
    "Commencez par nommer l’organisation de votre équipe et vous-même. Vous pourrez modifier les deux plus tard dans les paramètres.",
  language: "Langue / Language",
  languageHelp:
    "La langue de l’application dans ce navigateur. Vous pourrez la modifier plus tard dans les paramètres personnels.",
  organizationName: "Nom de l’organisation",
  organizationPlaceholder: "p. ex. Acme SAS",
  yourName: "Votre nom affiché",
  yourNameHelp: "Affiché sur les tâches qui vous sont assignées et sur vos commentaires.",
  sampleTitle: "Le projet d’exemple",
  sampleHelp: "« {{name}} » contient des exemples de tâches, un diagramme de Gantt et des pages de wiki.",
  sampleChoice: "Que faire du projet d’exemple ?",
  keepSample: "Le garder pour faire des essais (vous pourrez le supprimer plus tard)",
  removeSample: "Le supprimer et partir de zéro",
  projectTitle: "Créer votre premier projet",
  projectHelp:
    "L’endroit où se rassemble le travail de votre équipe. Un nom suffit ; les dates et les membres pourront suivre.",
  projectName: "Nom du projet",
  projectPlaceholder: "p. ex. Refonte du site web",
  inviteTitle: "Inviter votre équipe",
  inviteHelp:
    "Invitez par e-mail les personnes avec qui vous travaillez. Vous pourrez aussi inviter plus tard depuis Paramètres de l’organisation → Invitations.",
  invitedSoFar: "Invités ({{count}}) : {{emails}}",
  unsentInvite:
    "L’adresse saisie n’a pas encore été invitée. Appuyez sur « Envoyer l’invitation », ou effacez-la pour continuer.",
  next: "Suivant",
  back: "Retour",
  skip: "Passer",
  finish: "Commencer",
  saving: "Enregistrement…",
  failed: "Enregistrement impossible : {{message}}",
} satisfies LocaleTranslation<typeof onboardingPageJa, "fr">;
