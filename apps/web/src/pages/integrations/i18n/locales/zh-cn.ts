import type { LocaleTranslation } from "@/shared/i18n";
import type { integrationsJa } from "../ja";

export default {
  eventCount: "{{count}} 个事件",
  linkRepository: "关联仓库",
  endpointCount: "{{count}} 个端点",
  endpointName: "端点名称",
  source: "来源",
  createEndpoint: "创建端点",
  notifications: "通知",
  automations: "自动化",
  channelName: "频道名称",
  targetUrl: "目标 URL",
  addChannel: "添加频道",
  newToken: "新 token：{{token}} / {{endpoint}}",
  hidden: "隐藏",
  deleteRepository: "解除仓库",
  deleteRepositoryConfirm: "要将 {{name}} 从本组织解除吗？它的 Webhook 将不再更改项目，其他组织随后可以关联它。",
  organizationWebhook: "组织 Webhook",
  organizationWebhookHelp:
    "在 GitHub 仓库（或 GitHub 组织）的 Webhook 中填写此 URL 和 secret，content type 选 application/json。发到这里的事件只会更改本组织的仓库。",
  payloadUrl: "Payload URL",
  webhookSecret: "Secret",
  webhookSecretOnce: "请立即复制：此 secret 不会再次显示。",
  webhookSecretCreated: "创建于 {{date}}（secret 仅在创建时显示）",
  emptyOrganizationWebhook: "本组织还没有 Webhook secret。",
  createWebhookSecret: "创建 secret",
  rotateWebhookSecret: "创建新的 secret",
  rotateWebhookSecretConfirm: "要创建新的 secret 吗？当前的 secret 会立即失效：请同时在 GitHub 中更新。",
} satisfies LocaleTranslation<typeof integrationsJa, "zh-CN">;
