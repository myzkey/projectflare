import type { LocaleTranslation } from "@/shared/i18n";
import type { memberPageJa } from "../ja";

export default {
  back: "Zurück zu den Mitgliedern der Organisation",
  profile: "Profil",
  joined: "Beigetreten am {{date}}",
  openAccount: "Persönliche Einstellungen öffnen",
  projects: "Projekte",
  projectsHelp: "Die Projekte, in denen diese Person ist, unter denen, die Sie sehen können.",
  viaWorkspace: "Als {{role}} der Organisation ist diese Person Admin aller Projekte.",
  noProjects: "In keinem Projekt.",
  openTasks: "{{count}} offene Aufgaben zugewiesen",
  openTasks_one: "{{count}} offene Aufgabe zugewiesen",
  showTasks: "Aufgaben dieser Person anzeigen",
  open: "Öffnen",
  notFound: "Diese Person ist kein Mitglied der Organisation.",
} satisfies LocaleTranslation<typeof memberPageJa, "de">;
