import type { LocaleTranslation } from "@/shared/i18n";
import type { memberPageJa } from "../ja";

export default {
  back: "返回组织成员",
  profile: "个人资料",
  joined: "{{date}} 加入",
  openAccount: "打开个人设置",
  projects: "所属项目",
  projectsHelp: "在你可以查看的项目中，此人参与的项目。",
  viaWorkspace: "作为组织的{{role}}，此人是所有项目的管理员。",
  noProjects: "未参与任何项目。",
  openTasks: "负责 {{count}} 个未完成任务",
  showTasks: "查看其负责的任务",
  open: "打开",
  notFound: "此人不是组织成员。",
} satisfies LocaleTranslation<typeof memberPageJa, "zh-CN">;
