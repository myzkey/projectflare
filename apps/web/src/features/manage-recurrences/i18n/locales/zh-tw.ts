import type { LocaleTranslation } from "@/shared/i18n";
import type { manageRecurrencesJa } from "../ja";

export default {
  errors: {
    recurrence_limit_reached: "此專案的重複任務數量已達上限。請先刪除一個。",
  },
} satisfies LocaleTranslation<typeof manageRecurrencesJa, "zh-TW">;
