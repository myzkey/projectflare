import type { LocaleTranslation } from "@/shared/i18n";
import type { quickCreateTaskJa } from "../ja";

export default {
  title: "Hurtigopprettelse",
  taskTitle: "Oppgavetittel",
  project: "Prosjekt",
  details: "Ansvarlig og forfallsdato",
  keepOpen: "Legg til en til",
  create: "Legg til",
  openForm: "Åpne hele skjemaet",
  created: "Opprettet {{key}}",
  noProject: "Det finnes ikke noe prosjekt du kan legge til oppgaver i.",
} satisfies LocaleTranslation<typeof quickCreateTaskJa, "nb">;
