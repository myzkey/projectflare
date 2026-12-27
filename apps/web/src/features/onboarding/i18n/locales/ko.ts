import type { LocaleTranslation } from "@/shared/i18n";
import type { onboardingJa } from "../ja";

export default {
  checklistTitle: "시작하기",
  checklistProgress: "{{done}} / {{total}} 완료",
  hideChecklist: "숨기기",
  done: "완료",
  sampleTitle: "샘플 프로젝트 삭제",
  sampleHelp:
    "“{{name}}”은(는) 시험 삼아 써 보기 위한 프로젝트입니다. 필요 없어지면 작업과 위키까지 함께 삭제할 수 있습니다.",
  removeSample: "삭제",
  removeSampleConfirm: "“{{name}}”을(를) 작업, 위키, 첨부 파일까지 함께 삭제합니다. 되돌릴 수 없습니다.",
  removeSampleConfirmButton: "삭제",
  cancel: "취소",
  sampleRemoved: "샘플 프로젝트를 삭제했습니다.",
  projectTitle: "첫 프로젝트 만들기",
  projectHelp: "팀의 일을 모으는 곳입니다. 이름만으로 만들 수 있습니다.",
  createProject: "만들기",
  inviteTitle: "멤버 초대",
  inviteHelp: "이메일 주소로 초대합니다. 메일이 도착하지 않으면 초대 링크를 전달할 수도 있습니다.",
  invite: "초대",
  updatesTitle: "업데이트 준비",
  updatesHelp: "Deploy Hook을 한 번만 등록해 두면 새 릴리스가 나왔을 때 관리 화면에서 업데이트할 수 있습니다.",
  openUpdates: "설정 열기",
  welcomeTitle: "{{workspace}}에 오신 것을 환영합니다",
  welcomeHelp: "ProjectFlare에서 팀의 일은 다음 세 곳에서 시작하는 것을 추천합니다.",
  welcomeMyTasks: "내 작업: 내가 담당하는 작업을 마감이 가까운 순서로 볼 수 있습니다.",
  welcomeMentions: "알림: @멘션과 담당자 변경이 도착합니다. 댓글에 “@이름”을 쓰면 상대에게 알릴 수 있습니다.",
  welcomeProfile: "개인 설정: 표시 이름과 언어를 바꿀 수 있습니다.",
  openProfile: "개인 설정 열기",
  start: "시작하기",
} satisfies LocaleTranslation<typeof onboardingJa, "ko">;
