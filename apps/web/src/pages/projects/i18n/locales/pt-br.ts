import type { LocaleTranslation } from "@/shared/i18n";
import type { projectsPageJa } from "../ja";

export default {
  roadmap: "Roteiro",
  roadmapDescription: "Datas e marcos de {{count}} projetos",
  roadmapDescription_zero: "Datas e marcos de {{count}} projetos",
  roadmapDescription_one: "Datas e marcos de {{count}} projeto",
  roadmapDescription_many: "Datas e marcos de {{count}} projetos",
  all: "Todos os projetos",
  open: "{{count}} abertas",
  open_one: "{{count}} aberta",
  open_zero: "{{count}} abertas",
  behind: "Atrasado",
  onTrack: "No prazo",
  arrange: "Reordenar",
  doneArranging: "Concluir",
  moveUp: "Mover para cima",
  moveDown: "Mover para baixo",
  resetOrder: "Voltar à ordem padrão",
  empty: "Nenhum projeto ainda.",
} satisfies LocaleTranslation<typeof projectsPageJa, "pt-BR">;
