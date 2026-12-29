import type { LocaleTranslation } from "@/shared/i18n";
import type { taskStatusesJa } from "../ja";

export default {
  title: "Status",
  name: "Nome do status",
  color: "Cor do status",
  new: "Novo status",
  done: "Concluído",
  review: "Revisão",
  help: "As colunas do quadro e os estados das tarefas, da esquerda para a direita nesta ordem. As tarefas em um status marcado como concluído contam como concluídas no progresso e ficam fora do filtro de abertas e das atrasadas. As tarefas em um status marcado como revisão são as que o filtro de revisão mostra.",
  drag: "Arraste para reordenar {{name}}",
  moveUp: "Mover {{name}} para cima",
  moveDown: "Mover {{name}} para baixo",
  add: "Adicionar status",
  errors: {
    nameTaken: "Outro status tem este nome. Escolha outro.",
    failed: "Não foi possível salvar o status. Tente novamente.",
  },
} satisfies LocaleTranslation<typeof taskStatusesJa, "pt-BR">;
