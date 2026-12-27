import type { LocaleTranslation } from "@/shared/i18n";
import type { quickCreateTaskJa } from "../ja";

export default {
  title: "Adição rápida",
  taskTitle: "Título da tarefa",
  project: "Projeto",
  details: "Responsável e prazo",
  keepOpen: "Adicionar outra",
  create: "Adicionar",
  openForm: "Abrir o formulário completo",
  created: "{{key}} criada",
  noProject: "Não há nenhum projeto ao qual você possa adicionar tarefas.",
} satisfies LocaleTranslation<typeof quickCreateTaskJa, "pt-BR">;
