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
  help: "ستون‌های تابلو و حالت‌های وظیفه‌ها، از چپ به راست به همین ترتیب. وظیفه‌هایی که در وضعیتِ علامت‌خورده به‌عنوان انجام‌شده هستند، در پیشرفت انجام‌شده حساب می‌شوند و از پالایهٔ «باز» و از موارد دیرکرده کنار گذاشته می‌شوند.",
  drag: "برای جابه‌جایی {{name}} بکشید",
  moveUp: "انتقال {{name}} به بالا",
  moveDown: "انتقال {{name}} به پایین",
  add: "افزودن وضعیت",
  errors: {
    nameTaken: "وضعیت دیگری با این نام وجود دارد. نام دیگری انتخاب کنید.",
    failed: "ذخیرهٔ وضعیت ممکن نشد. لطفاً دوباره امتحان کنید.",
  },
} satisfies LocaleTranslation<typeof taskStatusesJa, "fa">;
