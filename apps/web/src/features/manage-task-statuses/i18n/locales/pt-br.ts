import type { LocaleTranslation } from "@/shared/i18n";
import type { taskStatusesJa } from "../ja";

export default {
  title: "Status",
  count: "{{count}} status",
  count_zero: "{{count}} status",
  count_one: "Um status",
  count_many: "{{count}} status",
  name: "Nome do status",
  color: "Cor do status",
  position: "Posição",
  new: "Novo status",
  done: "Concluído",
  help: "As colunas do quadro e os estados das tarefas, da esquerda para a direita nesta ordem. As tarefas em um status marcado como concluído contam como concluídas no progresso e ficam fora do filtro de abertas e das atrasadas.",
  drag: "Arraste para reordenar {{name}}",
  moveUp: "Mover {{name}} para cima",
  moveDown: "Mover {{name}} para baixo",
  add: "Adicionar status",
  errors: {
    nameTaken: "Outro status tem este nome. Escolha outro.",
    failed: "Não foi possível salvar o status. Tente novamente.",
  },
} satisfies LocaleTranslation<typeof taskStatusesJa, "pt-BR">;
