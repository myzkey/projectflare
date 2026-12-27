import type { LocaleTranslation } from "@/shared/i18n";
import type { layoutJa } from "../ja";

export default {
  signedIn: "已登入",
  noWorkspace: "沒有組織",
  noProject: "建立專案",
  nav: {
    overview: "總覽",
    plan: "甘特圖",
    integrations: "整合",
    plugins: "外掛",
  },
  pwa: {
    offline: "目前離線。重新連線後會刷新即時資料。",
    updateAvailable: "有新版本可用。",
    updateNow: "更新",
  },
} satisfies LocaleTranslation<typeof layoutJa, "zh-TW">;
