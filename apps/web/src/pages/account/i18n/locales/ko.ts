import type { LocaleTranslation } from "@/shared/i18n";
import type { accountJa } from "../ja";

export default {
  title: "개인 설정",
  display: "표시",
  language: "언어",
  languageHint: "이 브라우저에서 표시할 언어입니다.",
  memberships: "소속",
  membershipsHelp: "내가 참여하고 있는 조직과 프로젝트, 그리고 각각에서의 역할입니다.",
  organization: "조직",
  projects: "프로젝트",
  open: "열기",
  leave: "나가기",
  leaveConfirm: "{{name}}에서 나가시겠습니까? 다시 초대받을 때까지 이 조직의 프로젝트를 열 수 없습니다.",
  leaveLastOwner: "이 조직의 유일한 소유자입니다. 먼저 다른 사람을 소유자로 지정하세요.",
} satisfies LocaleTranslation<typeof accountJa, "ko">;
