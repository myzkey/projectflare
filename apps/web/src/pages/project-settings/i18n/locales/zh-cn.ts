import type { LocaleTranslation } from "@/shared/i18n";
import type { projectMembersJa } from "../ja";

export default {
  title: "项目成员",
  help: "组织的所有者和管理员是所有项目的管理员。",
  workspaceAdmin: "组织{{role}}",
  add: "添加成员",
  notInOrganization: "尚未加入组织的人，在被邀请加入组织后即可添加。",
  askAdmin: "要添加尚未加入组织的人，请联系组织管理员邀请对方。",
  inviteToOrganization: "邀请加入组织",
  person: "要添加的人",
  addButton: "添加",
  noOneToAdd: "组织的所有成员都已加入此项目。",
  added: "已添加 {{name}}。",
  removeConfirm: "要将 {{name}} 从此项目中移除吗？",
  removeHint: "将 {{name}} 从此项目中移除（仍保留在组织中）",
  removed: "已将 {{name}} 从项目中移除。",
  roles: "各角色可执行的操作",
} satisfies LocaleTranslation<typeof projectMembersJa, "zh-CN">;
