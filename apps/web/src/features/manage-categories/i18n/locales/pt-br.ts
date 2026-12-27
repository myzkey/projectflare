import type { LocaleTranslation } from "@/shared/i18n";
import type { manageCategoriesJa } from "../ja";

export default {
  title: "Categorias",
  description:
    "Organize as tarefas por tipo de trabalho, como design, desenvolvimento ou documentação. Escolha uma categoria ao criar ou editar uma tarefa.",
  empty: "Nenhuma categoria ainda. Adicione uma abaixo.",
  name: "Nome",
  color: "Cor",
  tasks: "{{count}} tarefas",
  tasks_zero: "{{count}} tarefas",
  tasks_one: "{{count}} tarefa",
  tasks_many: "{{count}} tarefas",
  noTasks: "Nenhuma tarefa",
  add: "Adicionar categoria",
  newName: "Nova categoria (ex.: Design)",
  remove: "Excluir {{name}}",
  removeConfirm: "Pressione novamente para excluir. As tarefas permanecem, sem categoria.",
  readOnly: "Editores e administradores do projeto podem alterar as categorias.",
  errors: {
    category_name_required: "Informe um nome.",
    category_name_too_long: "Use no máximo 60 caracteres.",
    category_name_taken: "Outra categoria tem este nome.",
    category_color_invalid: "A cor não é válida.",
    failed: "Não foi possível salvar.",
  },
} satisfies LocaleTranslation<typeof manageCategoriesJa, "pt-BR">;
