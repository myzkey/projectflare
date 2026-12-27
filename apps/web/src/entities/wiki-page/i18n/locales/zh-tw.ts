import type { LocaleTranslation } from "@/shared/i18n";
import type { wikiJa } from "../ja";

export default {
  pages: "頁面",
  pageCount: "{{count}} 個頁面",
  revisionCount: "{{count}} 個版本",
  pageTitle: "頁面標題",
  markdownBody: "Markdown 內容",
  savePage: "儲存頁面",
  revisions: "版本",
  history: "歷史",
} satisfies LocaleTranslation<typeof wikiJa, "zh-TW">;
