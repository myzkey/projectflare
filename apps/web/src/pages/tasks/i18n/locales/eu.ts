import type { LocaleTranslation } from "@/shared/i18n";
import type { taskListJa } from "../ja";

export default {
  search: "Bilatu zereginak",
  searchPlaceholder: "Bilatu proiektu honetan",
  noMatches: "Ez dago bat datorren zereginik.",
  notSet: "Ezarri gabe",
  unassigned: "Esleitu gabe",
  previousMonth: "Aurreko hilabetea",
  nextMonth: "Hurrengo hilabetea",
  previousWeek: "Aurreko astea",
  nextWeek: "Hurrengo astea",
  today: "Gaur",
  calendarRange: "Tartea",
  month: "Hilabetea",
  week: "Astea",
  moreTasks: "Beste {{count}}",
  openDay: "Zerrendatu {{date}} eguneko zereginak ({{count}})",
  noTasksOnDay: "Ez dago zereginik egun honetan.",
  noTasksThisMonth: "Ez dago hilabete honetan epemuga edo hasiera duen zereginik.",
  noTasksThisWeek: "Ez dago aste honetan epemuga edo hasiera duen zereginik.",
  undatedHidden: "Ez dira erakusten epemugarik eta hasiera-datarik ez duten {{count}} zeregin.",
  undatedHidden_one: "Epemugarik eta hasiera-datarik gabeko zeregina ez da erakusten.",
} satisfies LocaleTranslation<typeof taskListJa, "eu">;
