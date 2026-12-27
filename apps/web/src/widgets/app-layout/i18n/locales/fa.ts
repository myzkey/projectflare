import type { LocaleTranslation } from "@/shared/i18n";
import type { layoutJa } from "../ja";

export default {
  signedIn: "وارد شده",
  noWorkspace: "سازمانی وجود ندارد",
  noProject: "ایجاد پروژه",
  nav: {
    overview: "نمای کلی",
    plan: "نمودار گانت",
    wiki: "ویکی",
    integrations: "یکپارچه‌سازی‌ها",
  },
} satisfies LocaleTranslation<typeof layoutJa, "fa">;
