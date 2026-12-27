import type { LocaleTranslation } from "@/shared/i18n";
import type { layoutJa } from "../ja";

export default {
  signedIn: "已登录",
  noWorkspace: "没有组织",
  noProject: "创建项目",
  nav: {
    overview: "概览",
    plan: "甘特图",
    integrations: "集成",
    plugins: "插件",
  },
  pwa: {
    offline: "当前离线。重新连接后会刷新实时数据。",
    updateAvailable: "有新版本可用。",
    updateNow: "更新",
  },
} satisfies LocaleTranslation<typeof layoutJa, "zh-CN">;
