import type { LocaleTranslation } from "@/shared/i18n";
import type { manageMilestonesJa } from "../ja";

export default {
  title: "Marcos",
  description:
    "Os pontos para os quais o projeto trabalha, como um lançamento ou uma revisão. Coloque tarefas em um marco para ver o andamento na visão geral e no gráfico de Gantt.",
  empty: "Nenhum marco ainda. Adicione um abaixo.",
  name: "Nome",
  due: "Prazo",
  tasks: "{{done}} de {{total}} tarefas concluídas",
  noTasks: "Nenhuma tarefa",
  add: "Adicionar marco",
  newName: "Novo marco (ex.: Lançamento beta)",
  remove: "Excluir {{name}}",
  removeConfirm: "Pressione novamente para excluir. As tarefas permanecem, sem marco.",
  readOnly: "Editores e administradores do projeto podem alterar os marcos.",
  errors: {
    milestone_name_required: "Informe um nome.",
    milestone_name_too_long: "Use no máximo 120 caracteres.",
    milestone_name_taken: "Outro marco tem este nome.",
    milestone_due_invalid: "O prazo não é uma data válida.",
    failed: "Não foi possível salvar.",
  },
} satisfies LocaleTranslation<typeof manageMilestonesJa, "pt-BR">;
