import type { LocaleTranslation } from "@/shared/i18n";
import type { memberJa } from "../ja";

export default {
  unassigned: "未分配",
  workspaceRole: {
    owner: "所有者",
    admin: "管理员",
    member: "成员",
  },
  workspaceRoleHelp: {
    owner: "管理组织的一切，包括添加或更改所有者。",
    admin: "管理组织设置、邀请成员以及所有项目。",
    member: "只能查看自己参与的项目。",
  },
  projectRole: {
    admin: "管理员",
    editor: "编辑者",
    viewer: "查看者",
  },
  projectRoleHelp: {
    admin: "管理项目的设置、成员、状态和集成，并可导出项目。",
    editor: "可创建和编辑任务、评论和 Wiki 页面。",
    viewer: "只能查看。",
  },
  you: "你",
  role: "角色",
  projectRoleLabel: "项目角色",
  remove: "移除",
  email: "邮箱",
  noName: "未设置名称",
  error: {
    forbidden: "你没有执行此操作的权限。",
    owner_required: "只有所有者才能添加或更改所有者。",
    last_owner: "组织至少需要一位所有者。",
    already_member: "此人已是组织成员。",
    invalid_email: "请输入有效的邮箱地址。",
    invitation_email_mismatch: "请使用受邀的邮箱地址登录。",
    invitation_not_found: "找不到邀请，或邀请已过期。",
  },
} satisfies LocaleTranslation<typeof memberJa, "zh-CN">;
