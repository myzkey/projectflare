import type { LocaleTranslation } from "@/shared/i18n";
import type { editProjectJa } from "../ja";

export default {
  edit: "Paramètres du projet",
  general: "Informations",
  help: "La description et la période s’affichent sous À propos de ce projet, dans la vue d’ensemble.",
  icon: "Icône",
  color: "Couleur",
  none: "Aucune",
  colors: {
    blue: "Bleu",
    teal: "Bleu-vert",
    violet: "Violet",
    amber: "Ambre",
    rose: "Rose",
    green: "Vert",
  },
  otherIcon: "Autre emoji",
  otherIconHelp: "Saisissez ou collez un emoji qui n’est pas dans la liste.",
  iconRule: "Choisissez un seul emoji pour l’icône.",
  key: "Clé",
  keyHelp:
    "Le début des identifiants de ses tâches ({{example}}) : 2 à 6 lettres ou chiffres, commençant par une lettre, unique dans l’organisation.",
  keyChangeWarning:
    "Une nouvelle clé change l’identifiant de toutes les tâches de ce projet, en {{key}}-1 et ainsi de suite. Les liens et les notes qui utilisent les anciens identifiants ne les retrouveront plus.",
  keyRule: "Utilisez 2 à 6 lettres ou chiffres, en commençant par une lettre.",
  keyTaken: "Un autre projet utilise cette clé.",
  failed: "Enregistrement impossible : {{message}}",
  periodRule: "La date de fin doit être identique ou postérieure à la date de début.",
  saved: "Projet mis à jour.",
  adminsOnly: "Seuls les administrateurs du projet peuvent le modifier.",
} satisfies LocaleTranslation<typeof editProjectJa, "fr">;
