import type { LocaleTranslation } from "@/shared/i18n";
import type { accountJa } from "../ja";

export default {
  title: "تنظیمات شخصی",
  display: "نمایش",
  language: "زبان",
  languageHint: "زبان برنامه در این مرورگر.",
  memberships: "عضویت‌ها",
  membershipsHelp: "سازمان و پروژه‌هایی که عضو آن‌ها هستید و نقش شما در هر کدام.",
  organization: "سازمان",
  projects: "پروژه‌ها",
  open: "باز کردن",
  leave: "ترک",
  leaveConfirm: "{{name}} را ترک می‌کنید؟ تا وقتی کسی دوباره شما را دعوت نکند، نمی‌توانید پروژه‌های آن را باز کنید.",
  leaveLastOwner: "شما تنها مالک این سازمان هستید. ابتدا شخص دیگری را مالک کنید.",
} satisfies LocaleTranslation<typeof accountJa, "fa">;
