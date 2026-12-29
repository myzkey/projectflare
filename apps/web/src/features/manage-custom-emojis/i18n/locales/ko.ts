import type { LocaleTranslation } from "@/shared/i18n";
import type { customEmojiJa } from "../ja";

export default {
  title: "스탬프",
  help: "조직 전용 이모지로, 댓글에 반응할 때 사용합니다. 모든 멤버가 추가할 수 있으며, 추가한 사람과 관리자만 삭제할 수 있습니다.",
  name: "이름",
  nameHelp: "영문 소문자, 숫자, - 및 _ (최대 32자). 비워 두면 파일 이름을 사용합니다.",
  upload: "이미지 업로드",
  fileHint: "PNG, GIF, WebP 또는 JPEG, 최대 256KB",
  empty: "아직 스탬프가 없습니다.",
  addedBy: "{{name}}님이 {{date}}에 추가",
  delete: "삭제",
  deleteConfirm: "{{name}}을(를) 삭제할까요? 이 스탬프로 남긴 반응도 함께 삭제됩니다.",
  added: "{{name}}을(를) 추가했습니다",
  deleted: "{{name}}을(를) 삭제했습니다",
} satisfies LocaleTranslation<typeof customEmojiJa, "ko">;
