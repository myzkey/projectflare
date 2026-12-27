import type { LocaleTranslation } from "@/shared/i18n";
import type { integrationsJa } from "../ja";

export default {
  eventCount: "{{count}} eventos",
  linkRepository: "Vincular repositório",
  endpointName: "Nome do endpoint",
  createEndpoint: "Criar endpoint",
  notifications: "Notificações",
  automations: "Automações",
  channelName: "Nome do canal",
  targetUrl: "URL de destino",
  addChannel: "Adicionar canal",
  newToken: "Novo token: {{token}} / {{endpoint}}",
  hidden: "oculto",
  deleteRepository: "Liberar repositório",
  deleteRepositoryConfirm:
    "Liberar {{name}} desta organização? Os webhooks dele deixam de alterar o projeto, e outra organização poderá vinculá-lo.",
  organizationWebhook: "Webhook da organização",
  organizationWebhookHelp:
    "Informe esta URL e este segredo no webhook do repositório do GitHub (ou da organização do GitHub), com content type application/json. Os eventos enviados a ela alteram apenas os repositórios desta organização.",
  payloadUrl: "Payload URL",
  webhookSecret: "Segredo",
  webhookSecretOnce: "Copie agora: este segredo não será mostrado de novo.",
  webhookSecretCreated: "Criado em {{date}} (o segredo só é mostrado ao ser criado)",
  emptyOrganizationWebhook: "Ainda não há segredo de webhook da organização.",
  createWebhookSecret: "Criar segredo",
  rotateWebhookSecret: "Criar novo segredo",
  rotateWebhookSecretConfirm: "Criar um novo segredo? O atual para de funcionar na hora: atualize-o também no GitHub.",
} satisfies LocaleTranslation<typeof integrationsJa, "pt-BR">;
