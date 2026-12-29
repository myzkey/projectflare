import type { LocaleTranslation } from "@/shared/i18n";
import type { settingsJa } from "../ja";

export default {
  tabs: {
    general: "Geral",
    members: "Membros",
    invitations: "Convites",
    system: "Sistema",
    emoji: "Selos",
  },
  general: "Organização",
  name: "Nome da organização",
  saved: "Organização salva.",
  members: "Membros da organização",
  membersHelp:
    "Proprietários e administradores gerenciam todos os projetos. Os membros veem apenas os projetos aos quais foram adicionados em Membros do projeto.",
  removeConfirm: "Remover {{name}} da organização? A pessoa também sai de todos os projetos.",
  removed: "{{name}} foi removido da organização.",
  invitations: "Convites pendentes",
  noInvitations: "Nenhum convite pendente.",
  invitedBy: "Convidado por {{name}}",
  expires: "Válido até {{date}}",
  project: "Projeto: {{name}} ({{role}})",
  resend: "Reenviar",
  resent: "Convite reenviado.",
  resentLink: "Nenhum e-mail foi enviado. Um novo link foi copiado.",
  revoke: "Revogar",
  revoked: "Convite revogado.",
  readOnly: "Somente proprietários e administradores podem alterar as configurações da organização.",
} satisfies LocaleTranslation<typeof settingsJa, "pt-BR">;
