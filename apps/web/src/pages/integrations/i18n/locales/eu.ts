import type { LocaleTranslation } from "@/shared/i18n";
import type { integrationsJa } from "../ja";

export default {
  eventCount: "{{count}} gertaera",
  linkRepository: "Lotu biltegia",
  endpointCount: "{{count}} endpoint",
  endpointName: "Endpoint izena",
  createEndpoint: "Sortu endpointa",
  notifications: "Jakinarazpenak",
  automations: "Automatizazioak",
  channelName: "Kanalaren izena",
  targetUrl: "Helburuko URLa",
  addChannel: "Gehitu kanala",
  newToken: "Token berria: {{token}} / {{endpoint}}",
  hidden: "ezkutatuta",
  deleteRepository: "Askatu biltegia",
  deleteRepositoryConfirm:
    "{{name}} erakunde honetatik askatu? Bere webhookek ez dute proiektua aldatuko, eta beste erakunde batek lotu ahal izango du.",
  organizationWebhook: "Erakundearen webhooka",
  organizationWebhookHelp:
    "Jarri URL hau eta sekretu hau GitHub biltegiaren (edo GitHub erakundearen) webhookean, application/json content type-arekin. Hara bidalitako gertaerek erakunde honen biltegiak bakarrik aldatzen dituzte.",
  payloadUrl: "Payload URL",
  webhookSecret: "Sekretua",
  webhookSecretOnce: "Kopiatu orain: sekretu hau ez da berriro erakutsiko.",
  webhookSecretCreated: "{{date}} egunean sortua (sekretua sortzean bakarrik erakusten da)",
  emptyOrganizationWebhook: "Erakundeak ez du webhook sekreturik oraindik.",
  createWebhookSecret: "Sortu sekretua",
  rotateWebhookSecret: "Sortu sekretu berria",
  rotateWebhookSecretConfirm:
    "Sekretu berria sortu? Oraingoak berehala uzten dio funtzionatzeari: eguneratu GitHub-en ere.",
} satisfies LocaleTranslation<typeof integrationsJa, "eu">;
