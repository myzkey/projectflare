import type { LocaleTranslation } from "@/shared/i18n";
import type { wikiJa } from "../ja";

export default {
  pages: "페이지",
  pageCount: "{{count}}개 페이지",
  revisionCount: "{{count}}개 버전",
  pageTitle: "페이지 제목",
  slug: "슬러그",
  markdownBody: "Markdown 본문",
  savePage: "페이지 저장",
  revisions: "수정 이력",
  history: "이력",
} satisfies LocaleTranslation<typeof wikiJa, "ko">;
