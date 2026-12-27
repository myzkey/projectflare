import type { LocaleTranslation } from "@/shared/i18n";
import type { commandPaletteJa } from "../ja";

export default {
  label: "Søk eller gå til",
  placeholder: "Søk i prosjekter, oppgaver og sider",
  empty: "Ingen treff",
  pages: "Sider",
  projects: "Prosjekter",
  tasks: "Oppgaver",
  myTasks: "Mine oppgaver",
  roadmap: "Veikart",
  inbox: "Innboks",
  settings: "Organisasjonsinnstillinger",
  account: "Konto",
  newTask: "Ny oppgave",
} satisfies LocaleTranslation<typeof commandPaletteJa, "nb">;
