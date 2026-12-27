import type { LocaleTranslation } from "@/shared/i18n";
import type { taskJa } from "../ja";

export default {
  status: {
    todo: "A fazer",
    in_progress: "Em andamento",
    review: "Revisão",
    done: "Concluído",
    archived: "Arquivado",
  },
  priority: {
    low: "baixa",
    medium: "média",
    high: "alta",
    urgent: "urgente",
  },
  filter: {
    open: "Abertas",
    review: "Revisão",
    done: "Concluídas",
    overdue: "Atrasadas",
  },
  tasks: "Tarefas",
  count: "{{count}} tarefas",
  field: {
    description: "Descrição",
  },
  noDescription: "Sem descrição",
} satisfies LocaleTranslation<typeof taskJa, "pt-BR">;
