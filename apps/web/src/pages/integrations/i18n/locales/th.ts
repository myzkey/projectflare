import type { LocaleTranslation } from "@/shared/i18n";
import type { integrationsJa } from "../ja";

export default {
  eventCount: "{{count}} เหตุการณ์",
  linkRepository: "เชื่อม repository",
  endpointCount: "{{count}} endpoint",
  endpointName: "ชื่อ endpoint",
  createEndpoint: "สร้าง endpoint",
  notifications: "การแจ้งเตือน",
  automations: "ระบบอัตโนมัติ",
  channelName: "ชื่อช่อง",
  targetUrl: "URL ปลายทาง",
  addChannel: "เพิ่มช่อง",
  newToken: "โทเคนใหม่: {{token}} / {{endpoint}}",
  hidden: "ซ่อน",
  deleteRepository: "ปลดการเชื่อม repository",
  deleteRepositoryConfirm: "ปลด {{name}} ออกจากองค์กรนี้หรือไม่? webhook ของมันจะไม่เปลี่ยนโปรเจกต์อีก และองค์กรอื่นจะเชื่อมได้",
  organizationWebhook: "Webhook ขององค์กร",
  organizationWebhookHelp:
    "ใส่ URL และ secret นี้ใน webhook ของ repository บน GitHub (หรือองค์กรบน GitHub) โดยใช้ content type เป็น application/json เหตุการณ์ที่ส่งมาที่นี่จะเปลี่ยนเฉพาะ repository ขององค์กรนี้",
  payloadUrl: "Payload URL",
  webhookSecret: "Secret",
  webhookSecretOnce: "คัดลอกตอนนี้: secret นี้จะไม่แสดงอีก",
  webhookSecretCreated: "สร้างเมื่อ {{date}} (secret แสดงเฉพาะตอนสร้าง)",
  emptyOrganizationWebhook: "องค์กรยังไม่มี webhook secret",
  createWebhookSecret: "สร้าง secret",
  rotateWebhookSecret: "สร้าง secret ใหม่",
  rotateWebhookSecretConfirm: "สร้าง secret ใหม่หรือไม่? secret ปัจจุบันจะใช้ไม่ได้ทันที: อัปเดตใน GitHub ด้วย",
} satisfies LocaleTranslation<typeof integrationsJa, "th">;
