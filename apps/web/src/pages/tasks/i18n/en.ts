import type { TranslationOf } from "@/shared/i18n";
import type { taskListJa } from "./ja";

export const taskListEn = {
  search: "Search tasks",
  noMatches: "No tasks match.",
  board: "Board",
} as const satisfies TranslationOf<typeof taskListJa>;
