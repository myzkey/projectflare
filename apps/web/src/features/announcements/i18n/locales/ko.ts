import type { LocaleTranslation } from "@/shared/i18n";
import type { announcementsJa } from "../ja";

export default {
  help: "조직 관리자의 공지와 ProjectFlare 업데이트 소식이 도착합니다.",
  list: "공지 목록",
  empty: "아직 공지가 없습니다.",
  unread: "읽지 않음",
  justNow: "방금",
  markRead: "읽음으로 표시",
  markAllRead: "모두 읽음으로 표시",
  releaseTitle: "ProjectFlare가 {{tag}}(으)로 업데이트되었습니다",
  releaseAvailableTitle: "ProjectFlare {{tag}}이(가) 공개되었습니다",
  releaseAvailableHelp: "조직 설정의 “시스템”에서 업데이트할 수 있습니다.",
  openUpdates: "업데이트 화면 열기",
  releaseNotes: "릴리스 노트",
  system: "ProjectFlare",
  compose: "공지 작성",
  composeTitle: "공지 작성",
  composeHelp: "조직의 모든 사람의 “공지”에 전달됩니다.",
  title: "제목",
  titlePlaceholder: "예: 12/28 저녁에 점검이 있습니다",
  body: "본문(선택)",
  post: "게시",
  cancel: "취소",
  delete: "삭제",
  deleteConfirm: "이 공지를 삭제할까요?",
  failed: "저장하지 못했습니다: {{message}}",
} satisfies LocaleTranslation<typeof announcementsJa, "ko">;
