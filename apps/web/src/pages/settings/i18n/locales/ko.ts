import type { LocaleTranslation } from "@/shared/i18n";
import type { settingsJa } from "../ja";

export default {
  tabs: {
    general: "일반",
    members: "멤버",
    invitations: "초대 중",
    system: "시스템",
    emoji: "스탬프",
  },
  general: "조직 정보",
  name: "조직 이름",
  saved: "조직 정보를 저장했습니다.",
  members: "조직 멤버",
  membersHelp:
    "소유자와 관리자는 모든 프로젝트를 관리할 수 있습니다. 멤버는 프로젝트의 “멤버”에서 추가된 프로젝트만 볼 수 있습니다.",
  removeConfirm: "{{name}}을(를) 조직에서 제외할까요? 모든 프로젝트에서도 제외됩니다.",
  removed: "{{name}}을(를) 조직에서 제외했습니다.",
  invitations: "초대 중인 사람",
  noInvitations: "초대 중인 사람이 없습니다.",
  invitedBy: "{{name}} 님이 초대",
  expires: "{{date}}까지 유효",
  project: "프로젝트: {{name}}({{role}})",
  resend: "다시 보내기",
  resent: "초대를 다시 보냈습니다.",
  resentLink: "메일을 보내지 않았습니다. 새 링크를 복사했습니다.",
  revoke: "취소",
  revoked: "초대를 취소했습니다.",
  readOnly: "조직 설정은 소유자와 관리자만 변경할 수 있습니다.",
} satisfies LocaleTranslation<typeof settingsJa, "ko">;
