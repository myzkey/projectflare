import type { LocaleTranslation } from "@/shared/i18n";
import type { ganttJa } from "../ja";

export default {
  title: "Gráfico de Gantt",
  scale: {
    label: "Escala",
    day: "Dia",
    week: "Semana",
    month: "Mês",
  },
  today: "Hoje",
  fitAll: "Ajustar tudo",
  fitAllHint: "Mudar para a escala que mostra todas as tarefas com datas",
  showToday: "Ir para hoje",
  showUndated: "Mostrar sem datas",
  undated: "Sem datas",
  empty: "Nenhuma tarefa com datas ainda. Defina uma data de início ou um prazo para ver uma tarefa aqui.",
  datedCount: "{{dated}} de {{total}} com datas",
  dragHint: "Arraste uma barra para movê-la, ou as bordas para alterar a data de início ou o prazo.",
  dependencies: "Dependências",
  columns: {
    task: "Tarefa",
    start: "Início",
    due: "Prazo",
  },
  legend: "Legenda",
  weekend: "Fim de semana",
  previous: "Datas anteriores",
  next: "Datas posteriores",
  landscape: "Gire para a horizontal para ver mais datas",
} satisfies LocaleTranslation<typeof ganttJa, "pt-BR">;
