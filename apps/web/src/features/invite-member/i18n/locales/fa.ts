import type { LocaleTranslation } from "@/shared/i18n";
import type { inviteMemberJa } from "../ja";

export default {
  open: "دعوت عضو",
  title: "دعوت به سازمان",
  project: "پروژه برای پیوستن (اختیاری)",
  noProject: "هیچ (فقط سازمان)",
  email: "نشانی ایمیل برای دعوت",
  send: "ارسال دعوت",
  sent: "دعوت به {{email}} فرستاده شد.",
  added: "{{email}} به پروژه افزوده شد.",
  notSent: "ایمیلی فرستاده نشد. این پیوند را برای {{email}} بفرستید (معتبر تا {{date}}).",
  link: "پیوند دعوت",
  copy: "کپی",
  copied: "پیوند دعوت کپی شد.",
  hint: "افراد دعوت‌شده وقتی با این نشانی ایمیل وارد شوند، می‌پیوندند. ابتدا سیاست Cloudflare Access شما باید اجازهٔ ورود این نشانی (یا دامنهٔ آن) را بدهد.",
  accessGuide: "چگونه در Access به آن‌ها اجازه دهیم",
} satisfies LocaleTranslation<typeof inviteMemberJa, "fa">;
