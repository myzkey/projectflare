import type { LocaleTranslation } from "@/shared/i18n";
import type { pluginsJa } from "../ja";

export default {
  catalog: "แคตตาล็อกปลั๊กอิน",
  availableCount: "ใช้ได้ {{count}} รายการ",
  installedPlugins: "ปลั๊กอินที่ติดตั้งแล้ว",
  enabledCount: "เปิดใช้งาน {{count}} รายการ",
  installed: "ติดตั้งแล้ว",
  notInstalled: "ยังไม่ได้ติดตั้ง",
  install: "ติดตั้ง",
  enable: "เปิดใช้งาน",
  disable: "ปิดใช้งาน",
  enabled: "เปิดใช้งานอยู่",
  disabled: "ปิดใช้งานอยู่",
  runStatus: "สถานะการทำงาน",
  routeResult: "ผลลัพธ์ของ route",
  noRouteResult: "เรียกใช้ route ของปลั๊กอินเพื่อตรวจดูการตอบกลับ",
  capabilities: "สิทธิ์",
  hookCount: "{{count}} hook",
  routeCount: "{{count}} route",
  storageCount: "{{count}} ที่เก็บข้อมูล",
  noneInstalled: "ปลั๊กอินที่คุณติดตั้งจะแสดงที่นี่",
  adminsOnly: "เฉพาะเจ้าของและผู้ดูแลขององค์กรเท่านั้นที่ติดตั้งปลั๊กอินหรือเปิดปิดปลั๊กอินได้",
} satisfies LocaleTranslation<typeof pluginsJa, "th">;
