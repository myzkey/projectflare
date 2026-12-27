import type { LocaleTranslation } from "@/shared/i18n";
import type { accountJa } from "../ja";

export default {
  title: "Paramètres personnels",
  display: "Affichage",
  language: "Langue",
  languageHint: "La langue de l’application dans ce navigateur.",
  memberships: "Appartenances",
  membershipsHelp: "L’organisation et les projets dont vous faites partie, et votre rôle dans chacun.",
  organization: "Organisation",
  projects: "Projets",
  open: "Ouvrir",
  leave: "Quitter",
  leaveConfirm:
    "Quitter {{name}} ? Vous ne pourrez plus ouvrir ses projets tant que personne ne vous invite à nouveau.",
  leaveLastOwner: "Vous êtes le seul propriétaire de l’organisation. Nommez d’abord un autre propriétaire.",
} satisfies LocaleTranslation<typeof accountJa, "fr">;
