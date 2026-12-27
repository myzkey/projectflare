import type { LocaleTranslation } from "@/shared/i18n";
import type { manageRecurrencesJa } from "../ja";

export default {
  errors: {
    recurrence_limit_reached: "此项目的重复任务数量已达上限。请先删除一个。",
  },
} satisfies LocaleTranslation<typeof manageRecurrencesJa, "zh-CN">;
