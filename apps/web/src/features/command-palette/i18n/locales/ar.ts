import type { LocaleTranslation } from "@/shared/i18n";
import type { commandPaletteJa } from "../ja";

export default {
  label: "البحث أو الانتقال إلى",
  placeholder: "ابحث في المشاريع والمهام والصفحات",
  empty: "لا توجد نتائج مطابقة",
  pages: "الصفحات",
  projects: "المشاريع",
  tasks: "المهام",
  myTasks: "مهامي",
  roadmap: "خارطة الطريق",
  inbox: "صندوق الوارد",
  settings: "إعدادات المؤسسة",
  account: "الحساب",
  newTask: "مهمة جديدة",
} satisfies LocaleTranslation<typeof commandPaletteJa, "ar">;
