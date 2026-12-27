import type { LocaleTranslation } from "@/shared/i18n";
import type { projectSettingsNavJa } from "../ja";

export default {
  title: "项目设置",
  breadcrumb: "当前位置",
  overview: "概览",
  tabs: {
    general: "常规",
    milestones: "里程碑",
    categories: "分类",
    templates: "模板",
    recurrences: "重复",
    members: "成员",
    integrations: "集成",
    plugins: "插件",
    statuses: "状态",
    import: "导入",
    export: "导出",
  },
} satisfies LocaleTranslation<typeof projectSettingsNavJa, "zh-CN">;
