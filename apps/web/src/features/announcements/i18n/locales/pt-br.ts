import type { LocaleTranslation } from "@/shared/i18n";
import type { announcementsJa } from "../ja";

export default {
  help: "Avisos dos administradores da sua organização e as atualizações do ProjectFlare.",
  list: "Avisos",
  empty: "Nenhum aviso ainda.",
  unread: "Não lidos",
  justNow: "Agora mesmo",
  markRead: "Marcar como lido",
  markAllRead: "Marcar todos como lidos",
  releaseTitle: "O ProjectFlare foi atualizado para {{tag}}",
  releaseAvailableTitle: "O ProjectFlare {{tag}} foi lançado",
  releaseAvailableHelp: "Atualize na aba Sistema das configurações da organização.",
  openUpdates: "Abrir atualizações",
  releaseNotes: "Notas de versão",
  system: "ProjectFlare",
  compose: "Escrever um aviso",
  composeTitle: "Escrever um aviso",
  composeHelp: "Todos na organização o recebem em Avisos.",
  title: "Título",
  titlePlaceholder: "ex.: Manutenção na noite de 28 de dezembro",
  body: "Detalhes (opcional)",
  post: "Publicar",
  cancel: "Cancelar",
  delete: "Excluir",
  deleteConfirm: "Excluir este aviso?",
  failed: "Não foi possível salvar: {{message}}",
} satisfies LocaleTranslation<typeof announcementsJa, "pt-BR">;
