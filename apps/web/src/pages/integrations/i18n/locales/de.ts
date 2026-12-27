import type { LocaleTranslation } from "@/shared/i18n";
import type { integrationsJa } from "../ja";

export default {
  eventCount: "{{count}} Ereignisse",
  linkRepository: "Repository verknüpfen",
  endpointCount: "{{count}} Endpunkte",
  endpointName: "Endpunktname",
  createEndpoint: "Endpunkt erstellen",
  notifications: "Benachrichtigungen",
  automations: "Automatisierungen",
  channelName: "Kanalname",
  targetUrl: "Ziel-URL",
  addChannel: "Kanal hinzufügen",
  newToken: "Neues Token: {{token}} / {{endpoint}}",
  hidden: "ausgeblendet",
  deleteRepository: "Repository freigeben",
  deleteRepositoryConfirm:
    "{{name}} von dieser Organisation freigeben? Seine Webhooks ändern das Projekt nicht mehr, und eine andere Organisation kann es dann verknüpfen.",
  organizationWebhook: "Organisations-Webhook",
  organizationWebhookHelp:
    "Trage diese URL und dieses Secret im Webhook des GitHub-Repositorys (oder der GitHub-Organisation) ein, mit Content type application/json. Ereignisse an diese URL ändern nur die Repositorys dieser Organisation.",
  payloadUrl: "Payload URL",
  webhookSecret: "Secret",
  webhookSecretOnce: "Jetzt kopieren: Dieses Secret wird nicht noch einmal angezeigt.",
  webhookSecretCreated: "Erstellt am {{date}} (das Secret wird nur beim Erstellen angezeigt)",
  emptyOrganizationWebhook: "Noch kein Webhook-Secret für die Organisation.",
  createWebhookSecret: "Secret erstellen",
  rotateWebhookSecret: "Neues Secret erstellen",
  rotateWebhookSecretConfirm:
    "Ein neues Secret erstellen? Das aktuelle funktioniert sofort nicht mehr: Aktualisiere es auch in GitHub.",
} satisfies LocaleTranslation<typeof integrationsJa, "de">;
