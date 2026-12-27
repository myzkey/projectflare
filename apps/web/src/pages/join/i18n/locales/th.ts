import type { LocaleTranslation } from "@/shared/i18n";
import type { joinJa } from "../ja";

export default {
  inviteTitle: "เข้าร่วม {{workspace}}",
  invitedBy: "{{name}} เชิญคุณ",
  details: "คุณจะเข้าร่วมในชื่อ {{email}} ด้วยบทบาท{{role}}",
  project: 'คุณจะเข้าร่วมโปรเจกต์ "{{name}}" ในฐานะ{{role}}',
  accept: "ตอบรับคำเชิญ",
  joined: "เข้าร่วมแล้ว",
  open: "เปิด",
  accepting: "กำลังเข้าร่วม…",
  invalid: "ใช้คำเชิญนี้ไม่ได้",
  invalidHelp: "คำเชิญหมดอายุ ถูกเพิกถอน หรือถูกใช้ไปแล้ว ขอให้ผู้ที่เชิญคุณส่งใหม่อีกครั้ง",
  mismatch: "คำเชิญนี้สำหรับ {{email}} เข้าสู่ระบบด้วยอีเมลนั้น",
  signedInAs: "เข้าสู่ระบบในชื่อ {{email}}",
  noAccessTitle: "คุณยังไม่ได้อยู่ในองค์กรใด",
  noAccessHelp: "ProjectFlare ใช้ได้เฉพาะผู้ได้รับเชิญ ขอให้ผู้ดูแลองค์กรเชิญอีเมลนี้ แล้วเปิดหน้านี้อีกครั้งเพื่อเข้าร่วม",
  reload: "โหลดใหม่",
  setupTitle: "ตั้งค่า Cloudflare Access",
  setupHelp:
    "deploy เสร็จแล้ว ProjectFlare ทำงานหลัง Cloudflare Access ซึ่งบอกว่าใครเข้าสู่ระบบ จนกว่าจะตั้งค่าเสร็จ จะไม่มีใครเข้าสู่ระบบได้",
  setupAccessApp:
    "ในแดชบอร์ด Cloudflare เปิด Zero Trust → Access → Applications เพิ่มแอปพลิเคชันแบบ self-hosted สำหรับ {{host}} และกำหนดนโยบายที่อนุญาตทีมของคุณ (เช่น โดเมนอีเมลของคุณ)",
  setupVariables:
    "ใน Workers & Pages → Worker นี้ → Settings → Variables and Secrets ให้เพิ่ม ACCESS_TEAM_DOMAIN (เช่น acme.cloudflareaccess.com) และ ACCESS_AUD (Application Audience (AUD) Tag ของแอปพลิเคชัน)",
  setupSignIn: "โหลดหน้านี้ใหม่แล้วเข้าสู่ระบบ คนแรกที่เข้าสู่ระบบจะเป็นเจ้าขององค์กร",
  setupGuide: "เปิดคู่มือการตั้งค่า",
} satisfies LocaleTranslation<typeof joinJa, "th">;
