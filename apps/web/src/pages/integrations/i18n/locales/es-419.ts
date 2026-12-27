import type { LocaleTranslation } from "@/shared/i18n";
import type { integrationsJa } from "../ja";

export default {
  eventCount: "{{count}} eventos",
  linkRepository: "Vincular repositorio",
  endpointName: "Nombre del endpoint",
  source: "Origen",
  createEndpoint: "Crear endpoint",
  notifications: "Notificaciones",
  automations: "Automatizaciones",
  channelName: "Nombre del canal",
  targetUrl: "URL de destino",
  slackWebhookUrl: "URL de Slack Incoming Webhook",
  addChannel: "Agregar canal",
  newToken: "Nuevo token: {{token}} / {{endpoint}}",
  hidden: "oculto",
  deleteRepository: "Liberar repositorio",
  deleteRepositoryConfirm:
    "¿Liberar {{name}} de esta organización? Sus webhooks dejarán de cambiar el proyecto y otra organización podrá vincularlo.",
  organizationWebhook: "Webhook de la organización",
  organizationWebhookHelp:
    "Pon esta URL y este secreto en el webhook del repositorio de GitHub (o de la organización de GitHub), con content type application/json. Los eventos enviados a ella solo cambian los repositorios de esta organización.",
  payloadUrl: "Payload URL",
  webhookSecret: "Secreto",
  webhookSecretOnce: "Cópialo ahora: este secreto no se vuelve a mostrar.",
  webhookSecretCreated: "Creado el {{date}} (el secreto solo se muestra al crearlo)",
  emptyOrganizationWebhook: "Todavía no hay secreto de webhook de la organización.",
  createWebhookSecret: "Crear secreto",
  rotateWebhookSecret: "Crear un secreto nuevo",
  rotateWebhookSecretConfirm:
    "¿Crear un secreto nuevo? El actual deja de funcionar al instante: actualízalo también en GitHub.",
} satisfies LocaleTranslation<typeof integrationsJa, "es-419">;
