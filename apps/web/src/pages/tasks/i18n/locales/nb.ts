import type { LocaleTranslation } from "@/shared/i18n";
import type { taskListJa } from "../ja";

export default {
  search: "Søk i oppgaver",
  searchPlaceholder: "Søk i dette prosjektet",
  noMatches: "Ingen oppgaver samsvarer.",
  notSet: "Ikke angitt",
  unassigned: "Ikke tildelt",
  previousMonth: "Forrige måned",
  nextMonth: "Neste måned",
  previousWeek: "Forrige uke",
  nextWeek: "Neste uke",
  today: "I dag",
  calendarRange: "Periode",
  month: "Måned",
  week: "Uke",
  moreTasks: "{{count}} til",
  openDay: "Vis oppgavene for {{date}} ({{count}})",
  noTasksOnDay: "Ingen oppgaver denne dagen.",
  noTasksThisMonth: "Ingen oppgaver forfaller eller starter denne måneden.",
  noTasksThisWeek: "Ingen oppgaver forfaller eller starter denne uken.",
  undatedHidden: "{{count}} oppgaver uten verken forfallsdato eller startdato vises ikke.",
  undatedHidden_one: "{{count}} oppgave uten verken forfallsdato eller startdato vises ikke.",
} satisfies LocaleTranslation<typeof taskListJa, "nb">;
