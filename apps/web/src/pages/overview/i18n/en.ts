import type { TranslationOf } from "@/shared/i18n";
import type { overviewJa } from "./ja";

export const overviewEn = {
  attention: "Needs attention",
  emptyAttention: "Nothing overdue or due soon.",
  byStatus: "By status",
} as const satisfies TranslationOf<typeof overviewJa>;
