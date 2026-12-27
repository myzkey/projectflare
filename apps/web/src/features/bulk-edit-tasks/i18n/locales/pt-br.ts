import type { LocaleTranslation } from "@/shared/i18n";
import type { bulkEditTasksJa } from "../ja";

export default {
  select: "Selecionar “{{title}}”",
  selectAll: "Selecionar todas as tarefas exibidas",
  bar: "Alterar as tarefas selecionadas",
  selected: "{{count}} selecionadas",
  clear: "Limpar a seleção",
  status: "Status",
  priority: "Prioridade",
  assignee: "Responsável",
  due: "Prazo",
  choose: "Alterar…",
  updated: "{{count}} tarefas atualizadas",
} satisfies LocaleTranslation<typeof bulkEditTasksJa, "pt-BR">;
