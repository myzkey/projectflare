import type { LocaleTranslation } from "@/shared/i18n";
import type { roadmapJa } from "../ja";

export default {
  title: "Roteiro",
  expandAll: "Expandir tudo",
  collapseAll: "Recolher tudo",
  projectCount: "{{count}} projetos",
  projectCount_zero: "{{count}} projetos",
  projectCount_one: "{{count}} projeto",
  projectCount_many: "{{count}} projetos",
  noProjects: "Nenhum projeto para mostrar.",
  truncated: "Algumas tarefas não são mostradas, pois há tarefas demais.",
  unscheduled: "Sem datas",
  archivedCount: "{{count}} arquivadas",
  archivedCount_one: "{{count}} arquivada",
  archivedCount_many: "{{count}} arquivadas",
  columns: {
    project: "Projeto",
    state: "Status",
    progress: "Progresso",
  },
  state: {
    done: "Concluído",
    late: "Atrasado",
    atRisk: "Em risco",
    notStarted: "Não iniciado",
    onTrack: "No prazo",
  },
  legend: {
    label: "Legenda",
    progress: "Progresso",
    milestone: "Marco",
  },
} satisfies LocaleTranslation<typeof roadmapJa, "pt-BR">;
