import type { LocaleTranslation } from "@/shared/i18n";
import type { commentJa } from "../ja";

export default {
  title: "댓글",
  empty: "아직 댓글이 없습니다.",
  showMore: "댓글 더 보기",
  expand: "더 읽기",
  collapse: "접기",
  write: "댓글 작성",
} satisfies LocaleTranslation<typeof commentJa, "ko">;
