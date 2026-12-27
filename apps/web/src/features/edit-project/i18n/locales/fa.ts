import type { LocaleTranslation } from "@/shared/i18n";
import type { editProjectJa } from "../ja";

export default {
  edit: "تنظیمات پروژه",
  general: "جزئیات",
  help: "توضیح و بازهٔ زمانی در «دربارهٔ این پروژه» در نمای کلی نشان داده می‌شوند.",
  icon: "نماد",
  color: "رنگ",
  none: "هیچ",
  colors: {
    blue: "آبی",
    teal: "سبزآبی",
    violet: "بنفش",
    amber: "کهربایی",
    rose: "صورتی",
    green: "سبز",
  },
  otherIcon: "ایموجی دیگر",
  otherIconHelp: "یک ایموجی که در فهرست نیست تایپ یا جای‌گذاری کنید.",
  iconRule: "برای نماد فقط یک ایموجی انتخاب کنید.",
  key: "کلید",
  keyHelp: "ابتدای شناسهٔ وظیفه‌های آن ({{example}}): 2 تا 6 حرف یا رقم، که با حرف شروع شود و در سازمان یکتا باشد.",
  keyChangeWarning:
    "کلید جدید شناسهٔ همهٔ وظیفه‌های این پروژه را به {{key}}-1 و مانند آن تغییر می‌دهد. پیوندها و یادداشت‌هایی که شناسه‌های قدیمی دارند دیگر آن‌ها را پیدا نمی‌کنند.",
  keyRule: "از 2 تا 6 حرف یا رقم استفاده کنید که با حرف شروع شود.",
  keyTaken: "پروژهٔ دیگری از این کلید استفاده می‌کند.",
  failed: "ذخیره ممکن نشد: {{message}}",
  periodRule: "تاریخ پایان باید همان تاریخ شروع یا پس از آن باشد.",
  saved: "پروژه به‌روز شد.",
  adminsOnly: "فقط مدیران پروژه می‌توانند آن را ویرایش کنند.",
} satisfies LocaleTranslation<typeof editProjectJa, "fa">;
