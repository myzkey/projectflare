import type { LocaleTranslation } from "@/shared/i18n";
import type { projectsPageJa } from "../ja";

export default {
  roadmap: "Roteiro",
  roadmapDescription: "Datas e marcos de {{count}} projetos",
  all: "Todos os projetos",
  open: "{{count}} abertas",
  behind: "Atrasado",
  onTrack: "No prazo",
  arrange: "Reordenar",
  doneArranging: "Concluir",
  moveUp: "Mover para cima",
  moveDown: "Mover para baixo",
  resetOrder: "Voltar à ordem padrão",
  empty: "Nenhum projeto ainda.",
} satisfies LocaleTranslation<typeof projectsPageJa, "pt-BR">;
