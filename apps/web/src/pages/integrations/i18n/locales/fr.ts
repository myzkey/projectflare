import type { LocaleTranslation } from "@/shared/i18n";
import type { integrationsJa } from "../ja";

export default {
  eventCount: "{{count}} événements",
  owner: "Propriétaire",
  repo: "Dépôt",
  linkRepository: "Lier le dépôt",
  endpointName: "Nom de l’endpoint",
  createEndpoint: "Créer l’endpoint",
  channelName: "Nom du canal",
  targetUrl: "URL cible",
  slackWebhookUrl: "URL Slack Incoming Webhook",
  addChannel: "Ajouter un canal",
  newToken: "Nouveau jeton : {{token}} / {{endpoint}}",
  hidden: "masqué",
  deleteRepository: "Libérer le dépôt",
  deleteRepositoryConfirm:
    "Libérer {{name}} de cette organisation ? Ses webhooks ne modifient plus le projet, et une autre organisation peut alors le lier.",
  organizationWebhook: "Webhook de l’organisation",
  organizationWebhookHelp:
    "Indiquez cette URL et ce secret dans le webhook du dépôt GitHub (ou de l’organisation GitHub), avec le content type application/json. Les événements envoyés à cette URL ne modifient que les dépôts de cette organisation.",
  payloadUrl: "Payload URL",
  webhookSecret: "Secret",
  webhookSecretOnce: "Copiez-le maintenant : ce secret ne sera plus affiché.",
  webhookSecretCreated: "Créé le {{date}} (le secret n’est affiché qu’à sa création)",
  emptyOrganizationWebhook: "Pas encore de secret de webhook pour l’organisation.",
  createWebhookSecret: "Créer le secret",
  rotateWebhookSecret: "Créer un nouveau secret",
  rotateWebhookSecretConfirm:
    "Créer un nouveau secret ? L’actuel cesse aussitôt de fonctionner : mettez-le aussi à jour dans GitHub.",
} satisfies LocaleTranslation<typeof integrationsJa, "fr">;
