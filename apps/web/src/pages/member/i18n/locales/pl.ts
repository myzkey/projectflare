import type { LocaleTranslation } from "@/shared/i18n";
import type { memberPageJa } from "../ja";

export default {
  back: "Wróć do członków organizacji",
  profile: "Profil",
  joined: "Dołączył(a) {{date}}",
  openAccount: "Otwórz ustawienia osobiste",
  projects: "Projekty",
  projectsHelp: "Projekty, do których należy ta osoba, spośród tych, które widzisz.",
  viaWorkspace: "Jako {{role}} organizacji jest administratorem wszystkich projektów.",
  noProjects: "Nie należy do żadnego projektu.",
  openTasks: "Przypisane otwarte zadania: {{count}}",
  openTasks_one: "Przypisane otwarte zadania: {{count}}",
  openTasks_few: "Przypisane otwarte zadania: {{count}}",
  openTasks_many: "Przypisane otwarte zadania: {{count}}",
  showTasks: "Pokaż zadania tej osoby",
  open: "Otwórz",
  notFound: "Ta osoba nie jest członkiem organizacji.",
} satisfies LocaleTranslation<typeof memberPageJa, "pl">;
