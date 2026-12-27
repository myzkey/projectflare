import type { LocaleTranslation } from "@/shared/i18n";
import type { memberPageJa } from "../ja";

export default {
  back: "بازگشت به اعضای سازمان",
  profile: "نمایه",
  joined: "پیوسته در {{date}}",
  openAccount: "باز کردن تنظیمات شخصی",
  projects: "پروژه‌ها",
  projectsHelp: "پروژه‌هایی که این شخص در آن‌هاست، از میان پروژه‌هایی که شما می‌بینید.",
  viaWorkspace: "به‌عنوان {{role}} سازمان، مدیر همهٔ پروژه‌هاست.",
  noProjects: "در هیچ پروژه‌ای نیست.",
  openTasks: "{{count}} وظیفهٔ باز واگذارشده",
  openTasks_one: "{{count}} وظیفهٔ باز واگذارشده",
  showTasks: "نمایش وظیفه‌هایش",
  open: "باز کردن",
  notFound: "این شخص عضو سازمان نیست.",
} satisfies LocaleTranslation<typeof memberPageJa, "fa">;
