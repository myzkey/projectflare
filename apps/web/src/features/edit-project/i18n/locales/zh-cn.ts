import type { LocaleTranslation } from "@/shared/i18n";
import type { editProjectJa } from "../ja";

export default {
  edit: "项目设置",
  general: "基本信息",
  help: "描述和起止日期会显示在概览的“关于此项目”中。",
  icon: "图标",
  color: "颜色",
  none: "无",
  colors: {
    blue: "蓝色",
    teal: "青色",
    violet: "紫色",
    amber: "琥珀色",
    rose: "玫瑰色",
    green: "绿色",
  },
  otherIcon: "其他表情符号",
  otherIconHelp: "可输入或粘贴一个列表中没有的表情符号。",
  iconRule: "图标只能使用一个表情符号。",
  key: "项目代号",
  keyHelp: "任务 ID 的前缀（{{example}}）：以字母开头的 2–6 位字母或数字，在组织内不能重复。",
  keyChangeWarning:
    "更改项目代号后，此项目所有任务的 ID 都会变为 {{key}}-1 这样的形式。使用旧 ID 的链接和笔记将无法再找到它们。",
  keyRule: "请使用以字母开头的 2–6 位字母或数字。",
  keyTaken: "此项目代号已被其他项目使用。",
  failed: "无法保存：{{message}}",
  periodRule: "结束日期不能早于开始日期。",
  saved: "已更新项目。",
  adminsOnly: "只有该项目的管理员才能编辑项目。",
} satisfies LocaleTranslation<typeof editProjectJa, "zh-CN">;
