import type { LocaleTranslation } from "@/shared/i18n";
import type { commandPaletteJa } from "../ja";

export default {
  label: "Pesquisar ou ir para",
  placeholder: "Pesquisar projetos, tarefas e páginas",
  empty: "Nada corresponde",
  pages: "Páginas",
  projects: "Projetos",
  tasks: "Tarefas",
  myTasks: "Minhas tarefas",
  roadmap: "Roteiro",
  inbox: "Caixa de entrada",
  settings: "Configurações da organização",
  account: "Conta",
  newTask: "Nova tarefa",
} satisfies LocaleTranslation<typeof commandPaletteJa, "pt-BR">;
