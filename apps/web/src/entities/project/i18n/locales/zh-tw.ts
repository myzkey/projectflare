import type { LocaleTranslation } from "@/shared/i18n";
import type { projectJa } from "../ja";

export default {
  new: "新增專案",
  details: "基本資訊",
  name: "專案名稱",
  slug: "URL",
  slugHelp: "可透過 {{path}} 開啟。",
  slugRule: "僅限小寫英文字母、數字和連字號，最多 50 個字元，不能以連字號開頭或結尾。",
  slugTaken: "此 URL 已被其他專案使用。",
  description: "描述",
  startsOn: "開始日期",
  dueOn: "結束日期",
  members: "成員",
  membersHelp: "你將成為此專案的管理員。請選擇一起加入的人及其角色。",
  noOneElse: "組織中還沒有其他成員。你可以稍後再邀請。",
  workspaceRole: "組織{{role}}",
  adminEverywhere: "所有專案的管理員",
  notAdded: "不新增",
  create: "建立專案",
  created: "已建立 {{name}}。",
  adminsOnly: "只有組織的擁有者和管理員才能建立專案。",
} satisfies LocaleTranslation<typeof projectJa, "zh-TW">;
