import type { LocaleTranslation } from "@/shared/i18n";
import type { taskStatusesJa } from "../ja";

export default {
  title: "Statuser",
  count: "{{count}} statuser",
  count_one: "Én status",
  name: "Statusnavn",
  color: "Statusfarge",
  position: "Plassering",
  new: "Ny status",
  done: "Ferdig",
  help: "Tavlens kolonner og oppgavenes tilstander, fra venstre mot høyre i denne rekkefølgen. Oppgaver i en status merket som ferdig regnes som ferdige i fremdriften, og holdes utenfor åpne-filteret og det som er forsinket.",
  drag: "Dra for å endre rekkefølgen på {{name}}",
  moveUp: "Flytt {{name}} opp",
  moveDown: "Flytt {{name}} ned",
  add: "Legg til status",
  errors: {
    nameTaken: "En annen status har dette navnet. Velg et annet.",
    failed: "Statusen kunne ikke lagres. Prøv igjen.",
  },
} satisfies LocaleTranslation<typeof taskStatusesJa, "nb">;
