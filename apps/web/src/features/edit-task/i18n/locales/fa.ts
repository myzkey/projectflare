import type { LocaleTranslation } from "@/shared/i18n";
import type { editTaskJa } from "../ja";

export default {
  newTask: "وظیفهٔ جدید",
  editTask: "ویرایش وظیفه",
  create: "افزودن وظیفه",
  taskTitle: "عنوان وظیفه",
  dueBeforeStart: "سررسید باید همان تاریخ شروع یا پس از آن باشد.",
  copySuffix: " (رونوشت)",
  draftFound: "ورودی ذخیره‌نشده‌ای از {{date}} دارید.",
  draftFoundConflict: "ورودی ذخیره‌نشده‌ای از {{date}} دارید. از آن زمان شخص دیگری وظیفه را تغییر داده است.",
  restoreDraft: "بازیابی ورودی",
  discardDraft: "دور انداختن",
  template: "الگو",
  noTemplate: "هیچ",
  replaceWithTemplate: "آنچه تایپ کرده‌اید با مقادیر الگو جایگزین شود؟",
  replace: "جایگزینی",
} satisfies LocaleTranslation<typeof editTaskJa, "fa">;
