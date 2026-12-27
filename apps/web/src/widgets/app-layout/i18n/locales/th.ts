import type { LocaleTranslation } from "@/shared/i18n";
import type { layoutJa } from "../ja";

export default {
  signedIn: "ลงชื่อเข้าใช้แล้ว",
  noWorkspace: "ไม่มีองค์กร",
  noProject: "สร้างโปรเจกต์",
  nav: {
    overview: "ภาพรวม",
    plan: "แกนต์ชาร์ต",
    wiki: "วิกิ",
    integrations: "การเชื่อมต่อ",
  },
} satisfies LocaleTranslation<typeof layoutJa, "th">;
