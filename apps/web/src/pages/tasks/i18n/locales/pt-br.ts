import type { LocaleTranslation } from "@/shared/i18n";
import type { taskListJa } from "../ja";

export default {
  search: "Pesquisar tarefas",
  searchPlaceholder: "Pesquisar neste projeto",
  noMatches: "Nenhuma tarefa corresponde.",
  notSet: "Não definido",
  unassigned: "Sem responsável",
  previousMonth: "Mês anterior",
  nextMonth: "Próximo mês",
  previousWeek: "Semana anterior",
  nextWeek: "Próxima semana",
  today: "Hoje",
  calendarRange: "Intervalo",
  month: "Mês",
  week: "Semana",
  moreTasks: "Mais {{count}}",
  openDay: "Listar as tarefas de {{date}} ({{count}})",
  noTasksOnDay: "Nenhuma tarefa neste dia.",
  noTasksThisMonth: "Nenhuma tarefa vence ou começa neste mês.",
  noTasksThisWeek: "Nenhuma tarefa vence ou começa nesta semana.",
  undatedHidden: "{{count}} tarefas sem prazo nem data de início não são mostradas.",
  undatedHidden_zero: "{{count}} tarefas sem prazo nem data de início não são mostradas.",
  undatedHidden_one: "{{count}} tarefa sem prazo nem data de início não é mostrada.",
  undatedHidden_many: "{{count}} tarefas sem prazo nem data de início não são mostradas.",
} satisfies LocaleTranslation<typeof taskListJa, "pt-BR">;
