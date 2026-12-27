import type { LocaleTranslation } from "@/shared/i18n";
import type { manageMilestonesJa } from "../ja";

export default {
  title: "نقاط عطف",
  description:
    "نقطه‌هایی که پروژه به سوی آن‌ها کار می‌کند، مانند یک انتشار یا بازبینی. وظیفه‌ها را در یک نقطهٔ عطف بگذارید تا پیشرفت آن را در نمای کلی و نمودار گانت ببینید.",
  empty: "هنوز نقطهٔ عطفی نیست. یکی را در پایین اضافه کنید.",
  name: "نام",
  due: "سررسید",
  tasks: "{{done}} از {{total}} وظیفه انجام شده",
  noTasks: "بدون وظیفه",
  add: "افزودن نقطهٔ عطف",
  newName: "نقطهٔ عطف جدید (مثلاً انتشار بتا)",
  remove: "حذف {{name}}",
  removeConfirm: "برای حذف دوباره فشار دهید. وظیفه‌های آن باقی می‌مانند، بدون نقطهٔ عطف.",
  readOnly: "ویرایشگران و مدیران پروژه می‌توانند نقاط عطف آن را تغییر دهند.",
  errors: {
    milestone_name_required: "یک نام وارد کنید.",
    milestone_name_too_long: "حداکثر 120 نویسه استفاده کنید.",
    milestone_name_taken: "نقطهٔ عطف دیگری با این نام وجود دارد.",
    milestone_due_invalid: "سررسید تاریخ معتبری نیست.",
    failed: "ذخیره ممکن نشد.",
  },
} satisfies LocaleTranslation<typeof manageMilestonesJa, "fa">;
