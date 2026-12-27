import type { LocaleTranslation } from "@/shared/i18n";
import type { integrationsJa } from "../ja";

export default {
  eventCount: "{{count}} رویداد",
  linkRepository: "اتصال مخزن",
  endpointCount: "{{count}} endpoint",
  endpointName: "نام endpoint",
  createEndpoint: "ایجاد endpoint",
  notifications: "اعلان‌ها",
  automations: "خودکارسازی",
  channelName: "نام کانال",
  targetUrl: "URL مقصد",
  addChannel: "افزودن کانال",
  newToken: "توکن جدید: {{token}} / {{endpoint}}",
  hidden: "پنهان",
  deleteRepository: "آزاد کردن مخزن",
  deleteRepositoryConfirm:
    "{{name}} از این سازمان آزاد شود؟ وب‌هوک‌های آن دیگر پروژه را تغییر نمی‌دهند و سازمان دیگری می‌تواند آن را متصل کند.",
  organizationWebhook: "وب‌هوک سازمان",
  organizationWebhookHelp:
    "این URL و secret را در وب‌هوک مخزن GitHub (یا سازمان GitHub) با content type برابر application/json وارد کنید. رویدادهای ارسالی به آن فقط مخزن‌های این سازمان را تغییر می‌دهند.",
  payloadUrl: "Payload URL",
  webhookSecret: "Secret",
  webhookSecretOnce: "همین حالا کپی کنید: این secret دوباره نمایش داده نمی‌شود.",
  webhookSecretCreated: "ساخته‌شده در {{date}} (secret فقط هنگام ساخت نمایش داده می‌شود)",
  emptyOrganizationWebhook: "هنوز secret وب‌هوک سازمان ساخته نشده است.",
  createWebhookSecret: "ساخت secret",
  rotateWebhookSecret: "ساخت secret جدید",
  rotateWebhookSecretConfirm:
    "secret جدید ساخته شود؟ secret فعلی بلافاصله از کار می‌افتد: آن را در GitHub هم به‌روز کنید.",
} satisfies LocaleTranslation<typeof integrationsJa, "fa">;
