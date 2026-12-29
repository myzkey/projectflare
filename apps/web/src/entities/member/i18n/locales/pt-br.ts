import type { LocaleTranslation } from "@/shared/i18n";
import type { memberJa } from "../ja";

export default {
  unassigned: "Sem responsável",
  workspaceRole: {
    owner: "Proprietário",
    admin: "Administrador",
    member: "Membro",
  },
  projectRole: {
    admin: "Administrador",
    editor: "Editor",
    viewer: "Leitor",
  },
  projectRoleHelp: {
    admin: "Gerencia as configurações, os membros, os status e as integrações do projeto, e o exporta.",
    editor: "Cria e edita tarefas, comentários e páginas da wiki.",
    viewer: "Pode apenas visualizar.",
  },
  you: "Você",
  role: "Função",
  projectRoleLabel: "Função no projeto",
  remove: "Remover",
  error: {
    forbidden: "Você não tem permissão para fazer isso.",
    owner_required: "Somente proprietários podem adicionar ou alterar proprietários.",
    last_owner: "A organização precisa de pelo menos um proprietário.",
    already_member: "Esta pessoa já está na organização.",
    invalid_email: "Informe um endereço de e-mail válido.",
    invitation_email_mismatch: "Entre com o endereço de e-mail que foi convidado.",
    invitation_not_found: "O convite não foi encontrado ou expirou.",
  },
  mention: {
    label: "Pessoas",
    empty: "Nenhuma pessoa correspondente",
  },
} satisfies LocaleTranslation<typeof memberJa, "pt-BR">;
