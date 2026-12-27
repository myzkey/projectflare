import type { LocaleTranslation } from "@/shared/i18n";
import type { ganttJa } from "../ja";

export default {
  title: "Gantt-diagram",
  scale: {
    label: "Skala",
    day: "Dag",
    week: "Uke",
    month: "Måned",
  },
  today: "I dag",
  fitAll: "Vis alt",
  fitAllHint: "Bytt til skalaen som viser alle planlagte oppgaver",
  showToday: "Gå til i dag",
  showUndated: "Vis uplanlagte",
  undated: "Ingen datoer",
  empty: "Ingen planlagte oppgaver ennå. Angi en startdato eller forfallsdato for å se en oppgave her.",
  datedCount: "{{dated}} av {{total}} planlagt",
  dragHint: "Dra en stolpe for å flytte den, eller kantene for å endre startdato eller forfallsdato.",
  dependencies: "Avhengigheter",
  columns: {
    task: "Oppgave",
    start: "Start",
    due: "Forfall",
  },
  legend: "Tegnforklaring",
  weekend: "Helg",
  previous: "Tidligere datoer",
  next: "Senere datoer",
  landscape: "Snu til liggende for å se flere datoer",
} satisfies LocaleTranslation<typeof ganttJa, "nb">;
