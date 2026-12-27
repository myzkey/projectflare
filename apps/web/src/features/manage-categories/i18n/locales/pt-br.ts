import type { LocaleTranslation } from "@/shared/i18n";
import type { manageCategoriesJa } from "../ja";

export default {
  title: "Categorias",
  description:
    "Tipos de trabalho, como design, desenvolvimento ou documentação. O formulário e os detalhes de uma tarefa escolhem uma daqui.",
  empty: "Nenhuma categoria ainda. Adicione uma abaixo.",
  name: "Nome",
  color: "Cor",
  tasks: "{{count}} tarefas",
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
