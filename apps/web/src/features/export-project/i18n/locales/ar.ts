import type { LocaleTranslation } from "@/shared/i18n";
import type { exportProjectJa } from "../ja";

export default {
  title: "التصدير",
  description:
    "نزّل بيانات هذا المشروع كملف ZIP: المهام (CSV وJSON) والتعليقات والسجل والويكي (Markdown) والأعضاء والإعدادات.",
  withFiles: "تضمين المرفقات",
  download: "تنزيل ZIP",
  working: "جار التصدير…",
  progress: "{{kind}} {{done}} / {{total}}",
  done: "تم تنزيل {{name}}",
  failed: "تعذّر تصدير المشروع",
} satisfies LocaleTranslation<typeof exportProjectJa, "ar">;
