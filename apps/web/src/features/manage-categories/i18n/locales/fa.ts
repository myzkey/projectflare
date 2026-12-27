import type { LocaleTranslation } from "@/shared/i18n";
import type { manageCategoriesJa } from "../ja";

export default {
  title: "دسته‌بندی‌ها",
  description:
    "وظیفه‌ها را بر اساس نوع کار، مانند طراحی، پیاده‌سازی یا مستندسازی دسته‌بندی کنید. دسته‌بندی را هنگام ایجاد یا ویرایش وظیفه انتخاب کنید.",
  empty: "هنوز دسته‌بندی‌ای نیست. یکی را در پایین اضافه کنید.",
  name: "نام",
  color: "رنگ",
  tasks: "{{count}} وظیفه",
  tasks_one: "{{count}} وظیفه",
  noTasks: "بدون وظیفه",
  add: "افزودن دسته‌بندی",
  newName: "دسته‌بندی جدید (مثلاً طراحی)",
  remove: "حذف {{name}}",
  removeConfirm: "برای حذف دوباره فشار دهید. وظیفه‌های آن باقی می‌مانند، بدون دسته‌بندی.",
  readOnly: "ویرایشگران و مدیران پروژه می‌توانند دسته‌بندی‌های آن را تغییر دهند.",
  errors: {
    category_name_required: "یک نام وارد کنید.",
    category_name_too_long: "حداکثر 60 نویسه استفاده کنید.",
    category_name_taken: "دسته‌بندی دیگری با این نام وجود دارد.",
    category_color_invalid: "رنگ معتبر نیست.",
    failed: "ذخیره ممکن نشد.",
  },
} satisfies LocaleTranslation<typeof manageCategoriesJa, "fa">;
