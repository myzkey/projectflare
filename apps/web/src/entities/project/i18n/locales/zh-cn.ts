import type { LocaleTranslation } from "@/shared/i18n";
import type { projectJa } from "../ja";

export default {
  new: "新建项目",
  details: "基本信息",
  name: "项目名称",
  slug: "URL",
  slugHelp: "可通过 {{path}} 打开。",
  slugRule: "仅限小写字母、数字和连字符，最多 50 个字符，不能以连字符开头或结尾。",
  slugTaken: "此 URL 已被其他项目使用。",
  description: "描述",
  startsOn: "开始日期",
  dueOn: "结束日期",
  members: "成员",
  membersHelp: "你将成为此项目的管理员。请选择一起加入的人及其角色。",
  noOneElse: "组织中还没有其他成员。你可以稍后邀请。",
  workspaceRole: "组织{{role}}",
  adminEverywhere: "所有项目的管理员",
  notAdded: "不添加",
  create: "创建项目",
  created: "已创建 {{name}}。",
  adminsOnly: "只有组织的所有者和管理员才能创建项目。",
} satisfies LocaleTranslation<typeof projectJa, "zh-CN">;
