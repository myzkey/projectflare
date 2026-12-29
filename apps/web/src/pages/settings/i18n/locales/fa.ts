import type { LocaleTranslation } from "@/shared/i18n";
import type { settingsJa } from "../ja";

export default {
  tabs: {
    general: "عمومی",
    members: "اعضا",
    invitations: "دعوت‌ها",
    system: "سیستم",
    emoji: "استیکرها",
  },
  general: "سازمان",
  name: "نام سازمان",
  saved: "سازمان ذخیره شد.",
  members: "اعضای سازمان",
  membersHelp:
    "مالکان و مدیران همهٔ پروژه‌ها را مدیریت می‌کنند. اعضا فقط پروژه‌هایی را می‌بینند که در بخش «اعضا»ی آن پروژه افزوده شده‌اند.",
  removeConfirm: "{{name}} از سازمان حذف شود؟ از همهٔ پروژه‌ها هم خارج می‌شود.",
  removed: "{{name}} از سازمان حذف شد.",
  invitations: "دعوت‌های در انتظار",
  noInvitations: "دعوت در انتظاری نیست.",
  invitedBy: "دعوت‌شده توسط {{name}}",
  expires: "معتبر تا {{date}}",
  project: "پروژه: {{name}} ({{role}})",
  resend: "ارسال دوباره",
  resent: "دعوت دوباره فرستاده شد.",
  resentLink: "ایمیلی فرستاده نشد. پیوند جدیدی کپی شد.",
  revoke: "لغو",
  revoked: "دعوت لغو شد.",
  readOnly: "فقط مالکان و مدیران می‌توانند تنظیمات سازمان را تغییر دهند.",
} satisfies LocaleTranslation<typeof settingsJa, "fa">;
