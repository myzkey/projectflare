import type { LocaleTranslation } from "@/shared/i18n";
import type { wikiJa } from "../ja";

export default {
  pages: "الصفحات",
  pageCount: "{{count}} صفحات",
  revisionCount: "{{count}} مراجعات",
  pageTitle: "عنوان الصفحة",
  slug: "المعرّف",
  markdownBody: "نص Markdown",
  savePage: "حفظ الصفحة",
  revisions: "المراجعات",
  history: "السجل",
} satisfies LocaleTranslation<typeof wikiJa, "ar">;
