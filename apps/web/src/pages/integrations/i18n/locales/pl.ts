import type { LocaleTranslation } from "@/shared/i18n";
import type { integrationsJa } from "../ja";

export default {
  eventCount: "{{count}} zdarzeń",
  linkRepository: "Połącz repozytorium",
  endpointCount: "{{count}} endpointów",
  endpointName: "Nazwa endpointu",
  createEndpoint: "Utwórz endpoint",
  notifications: "Powiadomienia",
  automations: "Automatyzacje",
  channelName: "Nazwa kanału",
  targetUrl: "Docelowy URL",
  addChannel: "Dodaj kanał",
  newToken: "Nowy token: {{token}} / {{endpoint}}",
  hidden: "ukryte",
  deleteRepository: "Zwolnij repozytorium",
  deleteRepositoryConfirm:
    "Zwolnić {{name}} z tej organizacji? Jego webhooki przestaną zmieniać projekt, a inna organizacja będzie mogła je połączyć.",
  organizationWebhook: "Webhook organizacji",
  organizationWebhookHelp:
    "Wpisz ten URL i sekret w webhooku repozytorium GitHub (lub organizacji GitHub), z content type application/json. Zdarzenia wysłane na ten adres zmieniają tylko repozytoria tej organizacji.",
  payloadUrl: "Payload URL",
  webhookSecret: "Sekret",
  webhookSecretOnce: "Skopiuj go teraz: ten sekret nie zostanie pokazany ponownie.",
  webhookSecretCreated: "Utworzono {{date}} (sekret jest pokazywany tylko przy tworzeniu)",
  emptyOrganizationWebhook: "Organizacja nie ma jeszcze sekretu webhooka.",
  createWebhookSecret: "Utwórz sekret",
  rotateWebhookSecret: "Utwórz nowy sekret",
  rotateWebhookSecretConfirm: "Utworzyć nowy sekret? Obecny od razu przestanie działać: zaktualizuj go też w GitHub.",
} satisfies LocaleTranslation<typeof integrationsJa, "pl">;
