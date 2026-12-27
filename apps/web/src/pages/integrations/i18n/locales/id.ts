import type { LocaleTranslation } from "@/shared/i18n";
import type { integrationsJa } from "../ja";

export default {
  eventCount: "{{count}} event",
  linkRepository: "Hubungkan repositori",
  endpointCount: "{{count}} endpoint",
  endpointName: "Nama endpoint",
  createEndpoint: "Buat endpoint",
  notifications: "Notifikasi",
  automations: "Otomatisasi",
  channelName: "Nama kanal",
  targetUrl: "URL target",
  addChannel: "Tambah kanal",
  newToken: "Token baru: {{token}} / {{endpoint}}",
  hidden: "tersembunyi",
  deleteRepository: "Lepaskan repositori",
  deleteRepositoryConfirm:
    "Lepaskan {{name}} dari organisasi ini? Webhook-nya tidak lagi mengubah proyek, dan organisasi lain dapat menghubungkannya.",
  organizationWebhook: "Webhook organisasi",
  organizationWebhookHelp:
    "Masukkan URL dan secret ini ke webhook repositori GitHub (atau organisasi GitHub), dengan content type application/json. Event yang dikirim ke sana hanya mengubah repositori organisasi ini.",
  payloadUrl: "Payload URL",
  webhookSecret: "Secret",
  webhookSecretOnce: "Salin sekarang: secret ini tidak ditampilkan lagi.",
  webhookSecretCreated: "Dibuat pada {{date}} (secret hanya ditampilkan saat dibuat)",
  emptyOrganizationWebhook: "Belum ada secret webhook organisasi.",
  createWebhookSecret: "Buat secret",
  rotateWebhookSecret: "Buat secret baru",
  rotateWebhookSecretConfirm: "Buat secret baru? Secret saat ini langsung berhenti berfungsi: perbarui juga di GitHub.",
} satisfies LocaleTranslation<typeof integrationsJa, "id">;
