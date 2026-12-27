import type { LocaleTranslation } from "@/shared/i18n";
import type { taskJa } from "../ja";

export default {
  status: {
    todo: "Å gjøre",
    in_progress: "Pågår",
    review: "Gjennomgang",
    done: "Ferdig",
    archived: "Arkivert",
  },
  priority: {
    low: "lav",
    medium: "middels",
    high: "høy",
    urgent: "haster",
  },
  filter: {
    open: "Åpne",
    review: "Gjennomgang",
    done: "Ferdig",
    overdue: "Forsinket",
  },
  tasks: "Oppgaver",
  count: "{{count}} oppgaver",
  field: {
    description: "Beskrivelse",
  },
  noDescription: "Ingen beskrivelse",
} satisfies LocaleTranslation<typeof taskJa, "nb">;
