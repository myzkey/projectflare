import type { LocaleTranslation } from "@/shared/i18n";
import type { flowMetricsJa } from "../ja";

export default {
  title: "Métricas de fluxo",
  period: "Período",
  lastDays: "{{count}} dias",
  completed: "Concluídas",
  completedHint: "Tarefas concluídas no período",
  leadTime: "Mediana do tempo de entrega",
  leadTimeHint: "Da criação à conclusão",
  cycleTime: "Mediana do tempo de ciclo",
  cycleTimeHint: "Do início à conclusão",
  rework: "Retrabalho",
  reworkHint: "Vezes reabertas após a conclusão",
  timeInStatus: "Tempo em cada status (total)",
  throughput: "Concluídas por dia",
  throughputDay: "{{date}}: {{count}} concluídas",
  noValue: "—",
  unknownStatus: "Status excluído",
  empty:
    "Nenhuma atividade de tarefas neste período. As métricas vêm do histórico de mudanças de status (as mudanças feitas antes do início do histórico não são incluídas).",
  loading: "Calculando…",
  duration: {
    minutes: "{{value}} min.",
    hours: "{{value}}h",
    days: "{{value}} dias",
  },
} satisfies LocaleTranslation<typeof flowMetricsJa, "pt-BR">;
