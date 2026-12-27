import type { LocaleTranslation } from "@/shared/i18n";
import type { memberPageJa } from "../ja";

export default {
  back: "Tilbake til organisasjonens medlemmer",
  profile: "Profil",
  joined: "Ble med {{date}}",
  openAccount: "Åpne personlige innstillinger",
  projects: "Prosjekter",
  projectsHelp: "Prosjektene vedkommende er med i, blant dem du kan se.",
  viaWorkspace: "Som {{role}} i organisasjonen er vedkommende administrator for alle prosjekter.",
  noProjects: "Ikke med i noe prosjekt.",
  openTasks: "{{count}} åpne oppgaver tildelt",
  openTasks_one: "{{count}} åpen oppgave tildelt",
  showTasks: "Vis oppgavene til vedkommende",
  open: "Åpne",
  notFound: "Denne personen er ikke medlem av organisasjonen.",
} satisfies LocaleTranslation<typeof memberPageJa, "nb">;
