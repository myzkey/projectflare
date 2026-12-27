import type { LocaleTranslation } from "@/shared/i18n";
import type { onboardingJa } from "../ja";

export default {
  checklistTitle: "Primeiros passos",
  checklistProgress: "{{done}} de {{total}} concluídos",
  hideChecklist: "Ocultar",
  done: "Concluído",
  sampleTitle: "Remover o projeto de exemplo",
  sampleHelp:
    "“{{name}}” está aí para você experimentar. Remova-o com as tarefas e a wiki quando não precisar mais dele.",
  removeSample: "Remover",
  removeSampleConfirm: "Isto remove “{{name}}” com as tarefas, a wiki e os arquivos. Não pode ser desfeito.",
  removeSampleConfirmButton: "Remover",
  cancel: "Cancelar",
  sampleRemoved: "O projeto de exemplo foi removido.",
  projectTitle: "Crie seu primeiro projeto",
  projectHelp: "Onde o trabalho da sua equipe se reúne. Um nome basta para começar.",
  createProject: "Criar",
  inviteTitle: "Convide sua equipe",
  inviteHelp:
    "Convide pessoas por e-mail. Quando não for possível enviar o e-mail, você pode compartilhar o link de convite.",
  invite: "Convidar",
  updatesTitle: "Prepare-se para as atualizações",
  updatesHelp: "Registre um deploy hook uma vez, e as novas versões poderão ser instaladas pela tela de administração.",
  openUpdates: "Abrir configurações",
  welcomeTitle: "Boas-vindas a {{workspace}}",
  welcomeHelp: "Três lugares para começar o trabalho da sua equipe no ProjectFlare:",
  welcomeMyTasks: "Minhas tarefas: as tarefas atribuídas a você, as de prazo mais próximo primeiro.",
  welcomeMentions: "Notificações: @menções e atribuições. Escreva “@nome” em um comentário para avisar alguém.",
  welcomeProfile: "Configurações pessoais: seu nome de exibição e idioma.",
  openProfile: "Abrir configurações pessoais",
  start: "Começar",
} satisfies LocaleTranslation<typeof onboardingJa, "pt-BR">;
