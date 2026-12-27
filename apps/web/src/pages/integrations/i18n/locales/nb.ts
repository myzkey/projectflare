import type { LocaleTranslation } from "@/shared/i18n";
import type { integrationsJa } from "../ja";

export default {
  eventCount: "{{count}} hendelser",
  linkRepository: "Koble depot",
  endpointCount: "{{count}} endepunkter",
  endpointName: "Endepunktnavn",
  createEndpoint: "Opprett endepunkt",
  notifications: "Varsler",
  automations: "Automatiseringer",
  channelName: "Kanalnavn",
  targetUrl: "Mål-URL",
  addChannel: "Legg til kanal",
  newToken: "Ny token: {{token}} / {{endpoint}}",
  hidden: "skjult",
  deleteRepository: "Frigi depot",
  deleteRepositoryConfirm:
    "Frigi {{name}} fra denne organisasjonen? Webhookene endrer ikke lenger prosjektet, og en annen organisasjon kan da koble det.",
  organizationWebhook: "Organisasjonens webhook",
  organizationWebhookHelp:
    "Legg inn denne URL-en og hemmeligheten i webhooken til GitHub-depotet (eller GitHub-organisasjonen), med content type application/json. Hendelser sendt hit endrer bare denne organisasjonens depoter.",
  payloadUrl: "Payload URL",
  webhookSecret: "Hemmelighet",
  webhookSecretOnce: "Kopier den nå: denne hemmeligheten vises ikke igjen.",
  webhookSecretCreated: "Laget {{date}} (hemmeligheten vises bare når den lages)",
  emptyOrganizationWebhook: "Ingen webhook-hemmelighet for organisasjonen ennå.",
  createWebhookSecret: "Lag hemmelighet",
  rotateWebhookSecret: "Lag ny hemmelighet",
  rotateWebhookSecretConfirm:
    "Lage en ny hemmelighet? Den nåværende slutter å virke med en gang: oppdater den i GitHub også.",
} satisfies LocaleTranslation<typeof integrationsJa, "nb">;
