import type { LocaleTranslation } from "@/shared/i18n";
import type { memberJa } from "../ja";

export default {
  unassigned: "未指派",
  workspaceRole: {
    owner: "擁有者",
    admin: "管理員",
    member: "成員",
  },
  workspaceRoleHelp: {
    owner: "管理組織的一切，包括新增或變更擁有者。",
    admin: "管理組織設定、邀請成員以及所有專案。",
    member: "只能檢視自己參與的專案。",
  },
  projectRole: {
    admin: "管理員",
    editor: "編輯者",
    viewer: "檢視者",
  },
  projectRoleHelp: {
    admin: "管理專案的設定、成員、狀態和整合，並可匯出專案。",
    editor: "可建立和編輯任務、留言和 Wiki 頁面。",
    viewer: "只能檢視。",
  },
  you: "你",
  role: "角色",
  projectRoleLabel: "專案角色",
  remove: "移除",
  email: "電子郵件",
  noName: "未設定名稱",
  error: {
    forbidden: "你沒有執行此操作的權限。",
    owner_required: "只有擁有者才能新增或變更擁有者。",
    last_owner: "組織至少需要一位擁有者。",
    already_member: "此人已是組織成員。",
    invalid_email: "請輸入有效的電子郵件地址。",
    invitation_email_mismatch: "請使用受邀的電子郵件地址登入。",
    invitation_not_found: "找不到邀請，或邀請已過期。",
  },
} satisfies LocaleTranslation<typeof memberJa, "zh-TW">;
