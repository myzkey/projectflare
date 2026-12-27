import type { LocaleTranslation } from "@/shared/i18n";
import type { bulkEditTasksJa } from "../ja";

export default {
  select: "Selecionar “{{title}}”",
  selectAll: "Selecionar todas as tarefas exibidas",
  bar: "Alterar as tarefas selecionadas",
  selected: "{{count}} selecionadas",
  selected_one: "{{count}} selecionada",
  selected_zero: "{{count}} selecionadas",
  clear: "Limpar a seleção",
  status: "Status",
  priority: "Prioridade",
  assignee: "Responsável",
  due: "Prazo",
  choose: "Alterar…",
  updated: "{{count}} tarefas atualizadas",
  updated_zero: "{{count}} tarefas atualizadas",
  updated_one: "{{count}} tarefa atualizada",
  updated_many: "{{count}} tarefas atualizadas",
} satisfies LocaleTranslation<typeof bulkEditTasksJa, "pt-BR">;
