import type { LocaleTranslation } from "@/shared/i18n";
import type { bulkEditTasksJa } from "../ja";

export default {
  select: "Velg «{{title}}»",
  selectAll: "Velg alle viste oppgaver",
  bar: "Endre de valgte oppgavene",
  selected: "{{count}} valgt",
  clear: "Fjern utvalget",
  status: "Status",
  priority: "Prioritet",
  assignee: "Ansvarlig",
  due: "Forfallsdato",
  choose: "Endre…",
  updated: "Oppdaterte {{count}} oppgaver",
  updated_one: "Oppdaterte {{count}} oppgave",
} satisfies LocaleTranslation<typeof bulkEditTasksJa, "nb">;
