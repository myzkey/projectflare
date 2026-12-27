import type { LocaleTranslation } from "@/shared/i18n";
import type { projectMembersJa } from "../ja";

export default {
  title: "Membros do projeto",
  help: "Os proprietários e administradores da organização são administradores de todos os projetos.",
  workspaceAdmin: "{{role}} da organização",
  add: "Adicionar membros",
  notInOrganization: "Pessoas que ainda não estão na organização podem ser adicionadas depois de convidadas para ela.",
  askAdmin:
    "Para adicionar alguém que ainda não está na organização, peça a um administrador da organização para convidá-lo.",
  inviteToOrganization: "Convidar para a organização",
  person: "Pessoa a adicionar",
  addButton: "Adicionar",
  noOneToAdd: "Todos da organização já estão neste projeto.",
  added: "{{name}} foi adicionado.",
  removeConfirm: "Remover {{name}} deste projeto?",
  removeHint: "Remover {{name}} deste projeto (continua na organização)",
  removed: "{{name}} foi removido do projeto.",
  roles: "O que cada função pode fazer",
} satisfies LocaleTranslation<typeof projectMembersJa, "pt-BR">;
