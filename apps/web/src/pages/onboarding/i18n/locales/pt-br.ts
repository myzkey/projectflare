import type { LocaleTranslation } from "@/shared/i18n";
import type { onboardingPageJa } from "../ja";

export default {
  progress: "Etapa {{step}} de {{total}}",
  organizationTitle: "Boas-vindas ao ProjectFlare",
  organizationHelp:
    "Primeiro, dê um nome à organização da sua equipe e a você. Você pode alterar os dois depois nas configurações.",
  language: "Idioma / Language",
  languageHelp: "O idioma do app neste navegador. Você pode alterá-lo depois nas Configurações pessoais.",
  organizationName: "Nome da organização",
  organizationPlaceholder: "ex.: Acme Ltda.",
  yourName: "Seu nome de exibição",
  yourNameHelp: "Exibido nas tarefas atribuídas a você e nos seus comentários.",
  sampleTitle: "O projeto de exemplo",
  sampleHelp: "“{{name}}” tem tarefas, um gráfico de Gantt e páginas da wiki de exemplo.",
  sampleChoice: "O que fazer com o exemplo?",
  keepSample: "Mantê-lo para experimentar (você pode removê-lo depois)",
  removeSample: "Removê-lo e começar do zero",
  projectTitle: "Crie seu primeiro projeto",
  projectHelp: "Onde o trabalho da sua equipe se reúne. Um nome basta; datas e membros podem vir depois.",
  projectName: "Nome do projeto",
  projectPlaceholder: "ex.: Novo site",
  inviteTitle: "Convide sua equipe",
  inviteHelp:
    "Convide por e-mail as pessoas com quem você trabalha. Você também pode convidar depois em Configurações da organização → Convites.",
  invitedSoFar: "Convidados ({{count}}): {{emails}}",
  unsentInvite:
    "O endereço que você digitou ainda não foi convidado. Pressione “Enviar convite” ou apague-o para continuar.",
  next: "Avançar",
  back: "Voltar",
  skip: "Pular",
  finish: "Começar",
  saving: "Salvando…",
  failed: "Não foi possível salvar: {{message}}",
} satisfies LocaleTranslation<typeof onboardingPageJa, "pt-BR">;
