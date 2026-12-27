import type { LocaleTranslation } from "@/shared/i18n";
import type { onboardingPageJa } from "../ja";

export default {
  progress: "단계 {{step}} / {{total}}",
  organizationTitle: "ProjectFlare에 오신 것을 환영합니다",
  organizationHelp: "먼저 팀의 조직 이름과 내 이름을 정하세요. 둘 다 나중에 설정에서 바꿀 수 있습니다.",
  language: "언어 / Language",
  languageHelp: "이 브라우저에서 표시할 언어입니다. 나중에 개인 설정에서 바꿀 수 있습니다.",
  organizationName: "조직 이름",
  organizationPlaceholder: "예: 주식회사 샘플",
  yourName: "내 표시 이름",
  yourNameHelp: "작업 담당자와 댓글에 표시되는 이름입니다.",
  sampleTitle: "샘플 프로젝트",
  sampleHelp: "“{{name}}”에는 작업, 간트 차트, 위키 예시가 들어 있습니다.",
  sampleChoice: "샘플을 어떻게 할까요?",
  keepSample: "남겨 두고 써 보기(나중에 삭제할 수 있음)",
  removeSample: "삭제하고 빈 상태로 시작",
  projectTitle: "첫 프로젝트 만들기",
  projectHelp: "팀의 일을 모으는 곳입니다. 이름만으로 만들 수 있으며 기간과 멤버는 나중에 설정할 수 있습니다.",
  projectName: "프로젝트 이름",
  projectPlaceholder: "예: 웹사이트 리뉴얼",
  inviteTitle: "멤버 초대",
  inviteHelp: "함께 쓸 사람을 이메일 주소로 초대합니다. 나중에 “조직 설정 → 초대 중”에서도 초대할 수 있습니다.",
  invitedSoFar: "초대한 사람({{count}}): {{emails}}",
  unsentInvite:
    "입력한 이메일 주소로는 아직 초대를 보내지 않았습니다. “초대 보내기”를 누르거나 입력을 지운 뒤 진행하세요.",
  next: "다음",
  back: "이전",
  skip: "건너뛰기",
  finish: "시작하기",
  saving: "저장하는 중…",
  failed: "저장하지 못했습니다: {{message}}",
} satisfies LocaleTranslation<typeof onboardingPageJa, "ko">;
