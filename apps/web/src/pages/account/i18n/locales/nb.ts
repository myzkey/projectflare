import type { LocaleTranslation } from "@/shared/i18n";
import type { accountJa } from "../ja";

export default {
  title: "Personlige innstillinger",
  display: "Visning",
  language: "Språk",
  languageHint: "Appens språk i denne nettleseren.",
  memberships: "Medlemskap",
  membershipsHelp: "Organisasjonen og prosjektene du er med i, og rollen din i hver.",
  organization: "Organisasjon",
  projects: "Prosjekter",
  open: "Åpne",
  leave: "Forlat",
  leaveConfirm: "Forlate {{name}}? Du kan ikke åpne prosjektene før noen inviterer deg igjen.",
  leaveLastOwner: "Du er organisasjonens eneste eier. Gjør noen andre til eier først.",
} satisfies LocaleTranslation<typeof accountJa, "nb">;
