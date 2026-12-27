import type { LocaleTranslation } from "@/shared/i18n";
import type { projectJa } from "../ja";

export default {
  new: "Novo projeto",
  details: "Detalhes",
  name: "Nome do projeto",
  slug: "URL",
  slugHelp: "Abre em {{path}}.",
  slugRule: "Letras minúsculas, dígitos e hífens, até 50 caracteres, sem começar nem terminar com hífen.",
  slugTaken: "Outro projeto já usa esta URL.",
  description: "Descrição",
  startsOn: "Data de início",
  dueOn: "Data de término",
  members: "Membros",
  membersHelp: "Você será o administrador deste projeto. Escolha quem participa com você e as funções de cada um.",
  noOneElse: "Ainda não há mais ninguém na organização. Você pode convidar pessoas depois.",
  workspaceRole: "{{role}} da organização",
  adminEverywhere: "Administrador de todos os projetos",
  notAdded: "Não adicionado",
  create: "Criar projeto",
  created: "{{name}} foi criado.",
  adminsOnly: "Somente os proprietários e administradores da organização podem criar projetos.",
} satisfies LocaleTranslation<typeof projectJa, "pt-BR">;
