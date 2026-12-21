import type { TranslationOf } from "@/shared/i18n";
import type { changeTaskStatusJa } from "./ja";

export const changeTaskStatusEn = {
  markDone: "Mark “{{title}}” done",
  markOpen: "Mark “{{title}}” not done",
} as const satisfies TranslationOf<typeof changeTaskStatusJa>;
