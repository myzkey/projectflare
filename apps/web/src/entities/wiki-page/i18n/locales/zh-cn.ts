import type { LocaleTranslation } from "@/shared/i18n";
import type { wikiJa } from "../ja";

export default {
  pages: "页面",
  pageCount: "{{count}} 个页面",
  revisionCount: "{{count}} 个版本",
  pageTitle: "页面标题",
  markdownBody: "Markdown 内容",
  savePage: "保存页面",
  revisions: "版本",
  history: "历史",
} satisfies LocaleTranslation<typeof wikiJa, "zh-CN">;
