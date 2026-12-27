import type { LocaleTranslation } from "@/shared/i18n";
import type { memberJa } from "../ja";

export default {
  unassigned: "미할당",
  workspaceRole: {
    owner: "소유자",
    admin: "관리자",
    member: "멤버",
  },
  workspaceRoleHelp: {
    owner: "조직의 모든 것을 관리합니다. 소유자를 추가하거나 변경할 수도 있습니다.",
    admin: "조직 설정, 멤버 초대, 모든 프로젝트를 관리합니다.",
    member: "참여한 프로젝트만 볼 수 있습니다.",
  },
  projectRole: {
    admin: "관리자",
    editor: "편집자",
    viewer: "뷰어",
  },
  projectRoleHelp: {
    admin: "프로젝트의 설정, 멤버, 상태, 연동을 관리하고 내보낼 수 있습니다.",
    editor: "작업, 댓글, 위키 페이지를 만들고 편집할 수 있습니다.",
    viewer: "보기만 할 수 있습니다.",
  },
  you: "나",
  role: "역할",
  projectRoleLabel: "프로젝트 역할",
  remove: "제외",
  email: "이메일",
  noName: "이름 없음",
  error: {
    forbidden: "이 작업을 할 권한이 없습니다.",
    owner_required: "소유자를 추가하거나 변경할 수 있는 사람은 소유자뿐입니다.",
    last_owner: "조직에는 소유자가 한 명 이상 있어야 합니다.",
    already_member: "이 사람은 이미 조직의 멤버입니다.",
    invalid_email: "올바른 이메일 주소를 입력하세요.",
    invitation_email_mismatch: "초대받은 이메일 주소로 로그인하세요.",
    invitation_not_found: "초대를 찾을 수 없거나 만료되었습니다.",
  },
} satisfies LocaleTranslation<typeof memberJa, "ko">;
