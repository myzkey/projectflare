import type { LocaleTranslation } from "@/shared/i18n";
import type { attachmentJa } from "../ja";

export default {
  title: "미디어",
  mediaFile: "이미지 또는 동영상 파일",
  upload: "미디어 업로드",
  empty: "아직 미디어가 없습니다.",
  insert: "삽입",
  attach: "이미지·동영상 첨부",
  dropToComment: "놓아서 댓글에 첨부",
  copyMarkdown: "Markdown 복사",
} satisfies LocaleTranslation<typeof attachmentJa, "ko">;
