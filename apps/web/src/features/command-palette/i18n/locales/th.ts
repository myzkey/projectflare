import type { LocaleTranslation } from "@/shared/i18n";
import type { commandPaletteJa } from "../ja";

export default {
  label: "ค้นหาหรือไปที่",
  placeholder: "ค้นหาโปรเจกต์ งาน และหน้า",
  empty: "ไม่มีรายการที่ตรงกัน",
  pages: "หน้า",
  projects: "โปรเจกต์",
  tasks: "งาน",
  myTasks: "งานของฉัน",
  roadmap: "โรดแมป",
  inbox: "กล่องข้อความ",
  settings: "การตั้งค่าองค์กร",
  account: "บัญชี",
  newTask: "งานใหม่",
} satisfies LocaleTranslation<typeof commandPaletteJa, "th">;
