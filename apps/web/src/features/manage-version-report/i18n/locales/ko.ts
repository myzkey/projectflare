import type { LocaleTranslation } from "@/shared/i18n";
import type { manageVersionReportJa } from "../ja";

export default {
  title: "버전 정보 공유",
  help: "선택 사항입니다. 이 설치본이 실행 중인 버전을 ProjectFlare 관리자(메인테이너)에게 알려 지원과 보안 수정 계획에 활용합니다. 관리자가 켜기 전에는 아무것도 전송되지 않습니다. 업데이트 확인과는 별개의 설정입니다.",
  notAvailable: "이 설정은 처음 설정한 조직의 소유자와 관리자만 확인할 수 있습니다.",
  managed: "이 설치본은 제공업체가 운영하며 버전을 이미 파악하고 있습니다. 여기서는 버전 정보가 전송되지 않습니다.",
  loadFailed: "버전 정보 공유 설정을 불러오지 못했습니다. 페이지를 새로 고쳐 다시 시도하세요.",
  switchLabel: "버전 정보 전송",
  stateOn: "켜져 있습니다. 하루에 한 번 정도 전송됩니다.",
  stateBlocked: "켜져 있지만 지금은 아무것도 전송되지 않습니다.",
  stateOff: "꺼져 있습니다. 아무것도 전송되지 않습니다.",
  stateUnchosen: "아직 아무도 선택하지 않아 꺼져 있습니다. 아무것도 전송되지 않습니다.",
  blocked: {
    forcedOff:
      "이 설치본은 VERSION_REPORT 변수로 전송을 강제로 끄고 있습니다. 아무것도 전송되지 않으며 여기서 켤 수 없습니다.",
    noDestination:
      "전송 대상(VERSION_REPORT_URL 변수)이 설정되지 않아 아무것도 전송할 수 없습니다. 전송 대상이 설정될 때까지 켤 수 없습니다.",
    invalidDestination:
      "VERSION_REPORT_URL의 전송 대상이 일반 https 주소가 아니어서 아무것도 전송되지 않으며 켤 수도 없습니다.",
    build:
      "이 배포에는 공식 빌드 ID(16진수 12자)가 없어 아무것도 전송되지 않으며 켤 수도 없습니다. 공식 배포 스크립트로 배포하세요.",
    unreportable: "이 배포의 {{field}} 값이 전송할 수 있는 형식이 아니어서 아무것도 전송되지 않으며 켤 수도 없습니다.",
  },
  whatLabel: "전송 내용",
  whatValue: "아래에 표시된 6개 항목뿐입니다. 이름, 이메일 주소, URL, 건수, 작업이나 위키의 내용은 포함되지 않습니다.",
  destinationLabel: "전송 대상",
  destinationNone: "설정되지 않음",
  frequencyLabel: "빈도",
  frequencyValue: "약 24시간에 한 번",
  retentionLabel: "보관 기간",
  retentionValue:
    "마지막 전송 후 60일이 지나면 삭제됩니다. 수신 측 데이터베이스에서는 삭제된 기록을 최대 30일 더 복원할 수 있습니다.",
  stopLabel: "중지 방법",
  stopValue:
    "여기서 언제든지 끌 수 있습니다. 끈 시점부터 아무것도 전송되지 않습니다. VERSION_REPORT 변수를 off로 설정해도 중지됩니다.",
  payloadLabel: "이 설치본이 전송하는 내용",
  idPlaceholder: "켤 때 만들어지는 무작위 ID",
  idLabel: "인스턴스 ID",
  idHelp: "무작위 ID이며 사용자, 조직, 서버에 관한 정보로 만들어지지 않습니다. 껐다가 다시 켜도 같은 ID가 유지됩니다.",
  newId: "새 ID 만들기",
  newIdDone: "새 ID를 만들었습니다.",
  lastLabel: "마지막 시도",
  nextLabel: "다음 전송",
  result: {
    sent: "수신됨",
    rejected: "수신 측에서 거부함",
    redirected: "전송하지 않음: 전송 대상이 리디렉션으로 응답함",
    rateLimited: "수신 측에서 대기를 요청함",
    unavailable: "수신 측을 사용할 수 없었음",
    unreachable: "수신 측에 연결할 수 없었음",
  },
  turnedOn: "버전 정보 공유를 켰습니다.",
  turnedOff: "버전 정보 공유를 껐습니다. 더 이상 아무것도 전송되지 않습니다.",
  saveFailed: "저장하지 못했습니다. 다시 시도하세요.",
  details: "자세한 내용은 문서에서",
  onboardingTitle: "실행 중인 버전을 공유할까요?",
  onboardingHelp:
    "이 설치본이 실행 중인 버전을 ProjectFlare 관리자(메인테이너)에게 알릴 수 있습니다. 선택 사항이며 전송을 선택하지 않는 한 꺼진 상태로 유지됩니다. 나중에 설정 → 시스템에서 언제든지 바꿀 수 있습니다.",
  choiceLabel: "버전 정보 공유",
  choiceSend: "버전 정보 전송",
  choiceKeepOff: "전송하지 않음",
} satisfies LocaleTranslation<typeof manageVersionReportJa, "ko">;
