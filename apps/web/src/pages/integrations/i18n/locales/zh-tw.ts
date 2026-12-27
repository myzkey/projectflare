import type { LocaleTranslation } from "@/shared/i18n";
import type { integrationsJa } from "../ja";

export default {
  eventCount: "{{count}} 個事件",
  linkRepository: "連結儲存庫",
  endpointCount: "{{count}} 個端點",
  endpointName: "端點名稱",
  source: "來源",
  createEndpoint: "建立端點",
  notifications: "通知",
  automations: "自動化",
  channelName: "頻道名稱",
  targetUrl: "目標 URL",
  addChannel: "新增頻道",
  newToken: "新 token：{{token}} / {{endpoint}}",
  hidden: "隱藏",
  deleteRepository: "解除儲存庫",
  deleteRepositoryConfirm: "要將 {{name}} 從本組織解除嗎？它的 Webhook 將不再變更專案，其他組織之後可以連結它。",
  organizationWebhook: "組織 Webhook",
  organizationWebhookHelp:
    "在 GitHub 儲存庫（或 GitHub 組織）的 Webhook 中填入此 URL 與 secret，content type 選 application/json。送到這裡的事件只會變更本組織的儲存庫。",
  payloadUrl: "Payload URL",
  webhookSecret: "Secret",
  webhookSecretOnce: "請立即複製：此 secret 不會再次顯示。",
  webhookSecretCreated: "建立於 {{date}}（secret 僅在建立時顯示）",
  emptyOrganizationWebhook: "本組織尚未有 Webhook secret。",
  createWebhookSecret: "建立 secret",
  rotateWebhookSecret: "建立新的 secret",
  rotateWebhookSecretConfirm: "要建立新的 secret 嗎？目前的 secret 會立即失效：請同時在 GitHub 中更新。",
} satisfies LocaleTranslation<typeof integrationsJa, "zh-TW">;
