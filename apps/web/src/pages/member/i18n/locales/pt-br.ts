import type { LocaleTranslation } from "@/shared/i18n";
import type { memberPageJa } from "../ja";

export default {
  back: "Voltar para os membros da organização",
  profile: "Perfil",
  joined: "Entrou em {{date}}",
  openAccount: "Abrir configurações pessoais",
  projects: "Projetos",
  projectsHelp: "Os projetos dos quais a pessoa participa, entre os que você pode ver.",
  viaWorkspace: "Como {{role}} da organização, é administrador de todos os projetos.",
  noProjects: "Não participa de nenhum projeto.",
  openTasks: "{{count}} tarefas abertas atribuídas",
  openTasks_zero: "{{count}} tarefas abertas atribuídas",
  openTasks_one: "{{count}} tarefa aberta atribuída",
  openTasks_many: "{{count}} tarefas abertas atribuídas",
  showTasks: "Mostrar as tarefas da pessoa",
  open: "Abrir",
  notFound: "Esta pessoa não é membro da organização.",
} satisfies LocaleTranslation<typeof memberPageJa, "pt-BR">;
