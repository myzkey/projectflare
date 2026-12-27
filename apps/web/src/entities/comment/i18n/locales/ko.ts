import type { LocaleTranslation } from "@/shared/i18n";
import type { commentJa } from "../ja";

export default {
  expand: "더 읽기",
  collapse: "접기",
  write: "댓글 작성",
  send: "댓글 보내기",
  editComment: "댓글 편집",
  edited: "편집됨",
} satisfies LocaleTranslation<typeof commentJa, "ko">;
