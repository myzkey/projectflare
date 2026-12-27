import type { LocaleTranslation } from "@/shared/i18n";
import type { commandPaletteJa } from "../ja";

export default {
  label: "جست‌وجو یا رفتن به",
  placeholder: "جست‌وجوی پروژه‌ها، وظیفه‌ها و صفحه‌ها",
  empty: "موردی مطابقت ندارد",
  pages: "صفحه‌ها",
  projects: "پروژه‌ها",
  tasks: "وظایف",
  myTasks: "وظایف من",
  roadmap: "نقشهٔ راه",
  inbox: "صندوق ورودی",
  settings: "تنظیمات سازمان",
  account: "حساب",
  newTask: "وظیفهٔ جدید",
} satisfies LocaleTranslation<typeof commandPaletteJa, "fa">;
