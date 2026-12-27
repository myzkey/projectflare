import type { LocaleTranslation } from "@/shared/i18n";
import type { memberJa } from "../ja";

export default {
  unassigned: "واگذارنشده",
  workspaceRole: {
    owner: "مالک",
    admin: "مدیر",
    member: "عضو",
  },
  workspaceRoleHelp: {
    owner: "همه‌چیز سازمان، از جمله مالکان آن را مدیریت می‌کند.",
    admin: "تنظیمات سازمان، دعوت‌ها و همهٔ پروژه‌ها را مدیریت می‌کند.",
    member: "فقط پروژه‌هایی را می‌بیند که عضو آن‌هاست.",
  },
  projectRole: {
    admin: "مدیر",
    editor: "ویرایشگر",
    viewer: "بیننده",
  },
  projectRoleHelp: {
    admin: "تنظیمات، اعضا، وضعیت‌ها و یکپارچه‌سازی‌های پروژه را مدیریت می‌کند و از آن خروجی می‌گیرد.",
    editor: "وظیفه‌ها، دیدگاه‌ها و صفحه‌های ویکی را ایجاد و ویرایش می‌کند.",
    viewer: "فقط می‌تواند ببیند.",
  },
  you: "شما",
  role: "نقش",
  projectRoleLabel: "نقش در پروژه",
  remove: "حذف",
  email: "ایمیل",
  noName: "بدون نام",
  error: {
    forbidden: "شما اجازهٔ انجام این کار را ندارید.",
    owner_required: "فقط مالکان می‌توانند مالک اضافه یا تغییر دهند.",
    last_owner: "سازمان دست‌کم به یک مالک نیاز دارد.",
    already_member: "این شخص از قبل در سازمان است.",
    invalid_email: "یک نشانی ایمیل معتبر وارد کنید.",
    invitation_email_mismatch: "با نشانی ایمیلی که دعوت شده است وارد شوید.",
    invitation_not_found: "دعوت پیدا نشد یا منقضی شده است.",
  },
} satisfies LocaleTranslation<typeof memberJa, "fa">;
