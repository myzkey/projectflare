import type { LocaleTranslation } from "@/shared/i18n";
import type { editTaskJa } from "../ja";

export default {
  newTask: "Nova tarefa",
  editTask: "Editar tarefa",
  create: "Adicionar tarefa",
  taskTitle: "Título da tarefa",
  dueBeforeStart: "O prazo deve ser igual ou posterior à data de início.",
  copySuffix: " (cópia)",
  draftFound: "Você tem dados não salvos de {{date}}.",
  draftFoundConflict: "Você tem dados não salvos de {{date}}. A tarefa foi alterada por outra pessoa desde então.",
  restoreDraft: "Restaurar dados",
  discardDraft: "Descartar",
  template: "Modelo",
  noTemplate: "Nenhum",
  replaceWithTemplate: "Substituir o que você digitou pelos valores do modelo?",
  replace: "Substituir",
} satisfies LocaleTranslation<typeof editTaskJa, "pt-BR">;
