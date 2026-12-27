import type { LocaleTranslation } from "@/shared/i18n";
import type { wikiJa } from "../ja";

export default {
  pages: "صفحه‌ها",
  pageCount: "{{count}} صفحه",
  revisionCount: "{{count}} بازبینی",
  pageTitle: "عنوان صفحه",
  slug: "شناسه",
  markdownBody: "متن Markdown",
  savePage: "ذخیره صفحه",
  revisions: "بازبینی‌ها",
  history: "تاریخچه",
} satisfies LocaleTranslation<typeof wikiJa, "fa">;
