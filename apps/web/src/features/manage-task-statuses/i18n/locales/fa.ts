import type { LocaleTranslation } from "@/shared/i18n";
import type { taskStatusesJa } from "../ja";

export default {
  title: "وضعیت‌ها",
  count: "{{count}} وضعیت",
  count_one: "{{count}} وضعیت",
  name: "نام وضعیت",
  color: "رنگ وضعیت",
  position: "جایگاه",
  new: "وضعیت جدید",
  done: "انجام‌شده",
  help: "ترتیب وضعیت‌ها از بالا به پایین این فهرست، با ترتیب ستون‌های تابلو از راست به چپ یکسان است. وظیفه‌هایی که وضعیتشان به‌عنوان انجام‌شده مشخص شده، در پیشرفت پروژه تکمیل‌شده محسوب می‌شوند و در پالایهٔ وظیفه‌های باز یا با سررسید گذشته نمایش داده نمی‌شوند.",
  drag: "برای جابه‌جایی {{name}} بکشید",
  moveUp: "انتقال {{name}} به بالا",
  moveDown: "انتقال {{name}} به پایین",
  add: "افزودن وضعیت",
  errors: {
    nameTaken: "وضعیت دیگری با این نام وجود دارد. نام دیگری انتخاب کنید.",
    failed: "ذخیرهٔ وضعیت ممکن نشد. لطفاً دوباره امتحان کنید.",
  },
} satisfies LocaleTranslation<typeof taskStatusesJa, "fa">;
