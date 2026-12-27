import type { LocaleTranslation } from "@/shared/i18n";
import type { memberPageJa } from "../ja";

export default {
  back: "返回組織成員",
  profile: "個人資料",
  joined: "{{date}} 加入",
  openAccount: "開啟個人設定",
  projects: "所屬專案",
  projectsHelp: "在你可以檢視的專案中，此人參與的專案。",
  viaWorkspace: "身為組織的{{role}}，此人是所有專案的管理員。",
  noProjects: "未參與任何專案。",
  openTasks: "負責 {{count}} 個未完成任務",
  showTasks: "檢視其負責的任務",
  open: "開啟",
  notFound: "此人不是組織成員。",
} satisfies LocaleTranslation<typeof memberPageJa, "zh-TW">;
