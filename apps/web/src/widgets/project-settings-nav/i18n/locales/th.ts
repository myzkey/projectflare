import type { LocaleTranslation } from "@/shared/i18n";
import type { projectSettingsNavJa } from "../ja";

export default {
  title: "การตั้งค่าโปรเจกต์",
  breadcrumb: "คุณอยู่ที่นี่",
  overview: "ภาพรวม",
  tabs: {
    general: "ทั่วไป",
    milestones: "ไมล์สโตน",
    categories: "หมวดหมู่",
    templates: "เทมเพลต",
    recurrences: "งานที่เกิดซ้ำ",
    members: "สมาชิก",
    integrations: "การเชื่อมต่อ",
    plugins: "ปลั๊กอิน",
    statuses: "สถานะ",
    import: "นำเข้า",
    export: "ส่งออก",
  },
} satisfies LocaleTranslation<typeof projectSettingsNavJa, "th">;
