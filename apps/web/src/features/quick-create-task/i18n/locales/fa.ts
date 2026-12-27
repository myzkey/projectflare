import type { LocaleTranslation } from "@/shared/i18n";
import type { quickCreateTaskJa } from "../ja";

export default {
  title: "افزودن سریع",
  taskTitle: "عنوان وظیفه",
  project: "پروژه",
  details: "مسئول و سررسید",
  keepOpen: "افزودن یکی دیگر",
  create: "افزودن",
  openForm: "باز کردن فرم کامل",
  created: "{{key}} ایجاد شد",
  noProject: "پروژه‌ای نیست که بتوانید به آن وظیفه اضافه کنید.",
} satisfies LocaleTranslation<typeof quickCreateTaskJa, "fa">;
