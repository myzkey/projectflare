import type { LocaleTranslation } from "@/shared/i18n";
import type { pluginsJa } from "../ja";

export default {
  catalog: "外掛目錄",
  availableCount: "{{count}} 個可用",
  installedPlugins: "已安裝外掛",
  enabledCount: "{{count}} 個已啟用",
  installed: "已安裝",
  notInstalled: "未安裝",
  install: "安裝",
  enable: "啟用",
  disable: "停用",
  enabled: "已啟用",
  disabled: "已停用",
  runStatus: "執行狀態",
  routeResult: "路由結果",
  noRouteResult: "執行外掛路由以檢視回應。",
  capabilities: "權限",
  hookCount: "{{count}} 個掛鉤",
  routeCount: "{{count}} 條路由",
  storageCount: "{{count}} 個儲存區",
  noneInstalled: "你安裝的外掛會顯示在這裡。",
  adminsOnly: "只有組織的擁有者和管理員才能安裝外掛程式或啟用、停用外掛程式。",
} satisfies LocaleTranslation<typeof pluginsJa, "zh-TW">;
