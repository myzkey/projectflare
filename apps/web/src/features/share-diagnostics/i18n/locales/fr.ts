import type { LocaleTranslation } from "@/shared/i18n";
import type { shareDiagnosticsJa } from "../ja";

export default {
  title: "Diagnostic",
  help: "Versions, état de disponibilité et nombres de tâches d’arrière-plan, à joindre à un rapport de bogue ou à une question. Rien n’est envoyé automatiquement : vérifiez-le, copiez-le et partagez-le vous-même.",
  notAvailable:
    "Seuls les propriétaires et les administrateurs de l’organisation configurée en premier peuvent consulter le diagnostic.",
  show: "Afficher le diagnostic",
  refresh: "Actualiser",
  preview: "Ce qui sera copié",
  review:
    "Vérifiez-le avant de le partager. Il ne contient ni noms, ni adresses e-mail, ni URL, ni jetons, ni contenu des tâches ou du wiki.",
  copy: "Copier le diagnostic",
  copied: "Diagnostic copié.",
  loadFailed: "Impossible d’obtenir le diagnostic. Réessayez.",
  report: "Signaler un problème sur GitHub",
} satisfies LocaleTranslation<typeof shareDiagnosticsJa, "fr">;
