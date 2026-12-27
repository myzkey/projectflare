import type { LocaleTranslation } from "@/shared/i18n";
import type { joinJa } from "../ja";

export default {
  inviteTitle: "Participar de {{workspace}}",
  invitedBy: "{{name}} convidou você.",
  details: "Você entra como {{email}} com a função {{role}}.",
  project: "Você entra no projeto “{{name}}” como {{role}}.",
  accept: "Aceitar convite",
  joined: "Você entrou.",
  open: "Abrir",
  accepting: "Entrando…",
  invalid: "Este convite não pode ser usado",
  invalidHelp: "Ele expirou, foi revogado ou já foi usado. Peça à pessoa que convidou você para enviá-lo novamente.",
  mismatch: "Este convite é para {{email}}. Entre com esse endereço de e-mail.",
  signedInAs: "Conectado como {{email}}",
  noAccessTitle: "Você ainda não está em uma organização",
  noAccessHelp:
    "O ProjectFlare funciona só por convite. Peça a um administrador da organização para convidar este endereço de e-mail e depois abra a página novamente para entrar.",
  reload: "Recarregar",
  setupTitle: "Configure o Cloudflare Access",
  setupHelp:
    "O deploy foi concluído. O ProjectFlare roda atrás do Cloudflare Access, que informa quem faz login. Até que ele seja configurado, ninguém consegue entrar.",
  setupAccessApp:
    "No painel do Cloudflare, abra Zero Trust → Access → Applications, adicione uma aplicação self-hosted para {{host}} e dê a ela uma política que permita sua equipe (por exemplo, o domínio do seu e-mail).",
  setupVariables:
    "Em Workers & Pages → este Worker → Settings → Variables and Secrets, adicione ACCESS_TEAM_DOMAIN (ex.: acme.cloudflareaccess.com) e ACCESS_AUD (a Application Audience (AUD) Tag da aplicação).",
  setupSignIn:
    "Recarregue esta página e faça login. A primeira pessoa a entrar se torna a proprietária da organização.",
  setupGuide: "Abrir o guia de configuração",
} satisfies LocaleTranslation<typeof joinJa, "pt-BR">;
