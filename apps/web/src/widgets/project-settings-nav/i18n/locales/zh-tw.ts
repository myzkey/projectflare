import type { LocaleTranslation } from "@/shared/i18n";
import type { projectSettingsNavJa } from "../ja";

export default {
  title: "專案設定",
  breadcrumb: "目前位置",
  overview: "總覽",
  tabs: {
    general: "一般",
    milestones: "里程碑",
    categories: "分類",
    templates: "範本",
    recurrences: "重複",
    members: "成員",
    integrations: "整合",
    plugins: "外掛",
    statuses: "狀態",
    import: "匯入",
    export: "匯出",
  },
} satisfies LocaleTranslation<typeof projectSettingsNavJa, "zh-TW">;
