import type { LocaleTranslation } from "@/shared/i18n";
import type { projectMembersJa } from "../ja";

export default {
  title: "專案成員",
  help: "組織的擁有者和管理員是所有專案的管理員。",
  workspaceAdmin: "組織{{role}}",
  add: "新增成員",
  notInOrganization: "尚未加入組織的人，在受邀加入組織後即可新增。",
  askAdmin: "若要新增尚未加入組織的人，請聯絡組織管理員邀請對方。",
  inviteToOrganization: "邀請加入組織",
  person: "要新增的人",
  addButton: "新增",
  noOneToAdd: "組織的所有成員都已加入此專案。",
  added: "已新增 {{name}}。",
  removeConfirm: "要將 {{name}} 從此專案中移除嗎？",
  removeHint: "將 {{name}} 從此專案中移除（仍保留在組織中）",
  removed: "已將 {{name}} 從專案中移除。",
  roles: "各角色可執行的操作",
} satisfies LocaleTranslation<typeof projectMembersJa, "zh-TW">;
