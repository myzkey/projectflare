import type { LocaleTranslation } from "@/shared/i18n";
import type { pluginsJa } from "../ja";

export default {
  catalog: "插件目录",
  availableCount: "{{count}} 个可用",
  installedPlugins: "已安装插件",
  enabledCount: "{{count}} 个已启用",
  installed: "已安装",
  notInstalled: "未安装",
  install: "安装",
  enable: "启用",
  disable: "停用",
  enabled: "已启用",
  disabled: "已停用",
  runStatus: "运行状态",
  routeResult: "路由结果",
  noRouteResult: "运行插件路由以查看响应。",
  capabilities: "权限",
  hookCount: "{{count}} 个钩子",
  routeCount: "{{count}} 条路由",
  storageCount: "{{count}} 个存储",
  noneInstalled: "你安装的插件会显示在这里。",
  adminsOnly: "只有组织的所有者和管理员才能安装插件或启用、停用插件。",
} satisfies LocaleTranslation<typeof pluginsJa, "zh-CN">;
