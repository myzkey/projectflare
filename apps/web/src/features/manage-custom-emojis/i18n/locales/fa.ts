import type { LocaleTranslation } from "@/shared/i18n";
import type { customEmojiJa } from "../ja";

export default {
  title: "استیکرها",
  help: "ایموجی‌های اختصاصی سازمان برای واکنش به نظرها. همهٔ اعضا می‌توانند اضافه کنند؛ فقط کسی که آن را اضافه کرده یا مدیر می‌تواند حذفش کند.",
  name: "نام",
  nameHelp: "حروف کوچک لاتین، اعداد، - و _ (حداکثر ۳۲). برای استفاده از نام فایل خالی بگذارید.",
  upload: "بارگذاری تصویر",
  fileHint: "PNG، GIF، WebP یا JPEG، حداکثر ۲۵۶ کیلوبایت",
  empty: "هنوز استیکری نیست.",
  addedBy: "افزوده‌شده توسط {{name}} در {{date}}",
  delete: "حذف",
  deleteConfirm: "{{name}} حذف شود؟ واکنش‌های آن هم حذف می‌شوند.",
  added: "{{name}} افزوده شد",
  deleted: "{{name}} حذف شد",
} satisfies LocaleTranslation<typeof customEmojiJa, "fa">;
