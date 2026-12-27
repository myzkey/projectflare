import type { LocaleTranslation } from "@/shared/i18n";
import type { layoutJa } from "../ja";

export default {
  signedIn: "تم تسجيل الدخول",
  noWorkspace: "لا توجد مؤسسة",
  noProject: "إنشاء مشروع",
  nav: {
    overview: "نظرة عامة",
    plan: "مخطط جانت",
    wiki: "ويكي",
    integrations: "التكاملات",
  },
} satisfies LocaleTranslation<typeof layoutJa, "ar">;
