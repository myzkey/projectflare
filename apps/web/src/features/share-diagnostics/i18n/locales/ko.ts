import type { LocaleTranslation } from "@/shared/i18n";
import type { shareDiagnosticsJa } from "../ja";

export default {
  title: "진단 정보",
  help: "버그 신고나 문의에 첨부할 버전, 준비 상태, 백그라운드 작업 건수입니다. 자동으로 전송되지 않습니다. 내용을 확인한 뒤 복사하여 직접 공유하세요.",
  notAvailable: "진단 정보는 처음 설정한 조직의 소유자와 관리자만 확인할 수 있습니다.",
  show: "진단 정보 확인",
  refresh: "다시 가져오기",
  preview: "복사될 내용",
  review: "공유하기 전에 내용을 확인하세요. 이름, 이메일 주소, URL, 토큰, 작업이나 위키의 내용은 포함되지 않습니다.",
  copy: "진단 정보 복사",
  copied: "진단 정보를 복사했습니다.",
  loadFailed: "진단 정보를 가져오지 못했습니다. 다시 시도하세요.",
  report: "GitHub에서 문제 신고",
} satisfies LocaleTranslation<typeof shareDiagnosticsJa, "ko">;
