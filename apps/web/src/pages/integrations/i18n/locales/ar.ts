import type { LocaleTranslation } from "@/shared/i18n";
import type { integrationsJa } from "../ja";

export default {
  eventCount: "{{count}} أحداث",
  linkRepository: "ربط المستودع",
  endpointCount: "{{count}} نقاط نهاية",
  endpointName: "اسم نقطة النهاية",
  createEndpoint: "إنشاء نقطة نهاية",
  notifications: "الإشعارات",
  automations: "الأتمتة",
  channelName: "اسم القناة",
  targetUrl: "عنوان URL الهدف",
  addChannel: "إضافة قناة",
  newToken: "رمز جديد: {{token}} / {{endpoint}}",
  hidden: "مخفي",
  deleteRepository: "إلغاء ربط المستودع",
  deleteRepositoryConfirm:
    "هل تريد إلغاء ربط {{name}} بهذه المؤسسة؟ لن تغيّر خطافاته المشروع بعد الآن، ويمكن لمؤسسة أخرى ربطه.",
  organizationWebhook: "Webhook المؤسسة",
  organizationWebhookHelp:
    "أدخل عنوان URL هذا والسر في Webhook مستودع GitHub (أو مؤسسة GitHub)، بنوع المحتوى application/json. الأحداث المرسلة إليه تغيّر مستودعات هذه المؤسسة فقط.",
  payloadUrl: "Payload URL",
  webhookSecret: "السر",
  webhookSecretOnce: "انسخه الآن: لن يُعرض هذا السر مرة أخرى.",
  webhookSecretCreated: "أُنشئ في {{date}} (يُعرض السر عند إنشائه فقط)",
  emptyOrganizationWebhook: "لا يوجد سر Webhook للمؤسسة بعد.",
  createWebhookSecret: "إنشاء سر",
  rotateWebhookSecret: "إنشاء سر جديد",
  rotateWebhookSecretConfirm: "هل تريد إنشاء سر جديد؟ يتوقف السر الحالي عن العمل فورًا: حدّثه في GitHub أيضًا.",
} satisfies LocaleTranslation<typeof integrationsJa, "ar">;
