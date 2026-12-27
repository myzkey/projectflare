import type { LocaleTranslation } from "@/shared/i18n";
import type { wikiJa } from "../ja";

export default {
  pages: "หน้า",
  pageCount: "{{count}} หน้า",
  revisionCount: "{{count}} เวอร์ชัน",
  pageTitle: "ชื่อหน้า",
  markdownBody: "เนื้อหา Markdown",
  savePage: "บันทึกหน้า",
  revisions: "เวอร์ชัน",
  history: "ประวัติ",
} satisfies LocaleTranslation<typeof wikiJa, "th">;
