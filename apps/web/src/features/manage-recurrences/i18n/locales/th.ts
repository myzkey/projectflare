import type { LocaleTranslation } from "@/shared/i18n";
import type { manageRecurrencesJa } from "../ja";

export default {
  errors: {
    recurrence_limit_reached: "โปรเจกต์นี้มีงานที่เกิดซ้ำครบจำนวนสูงสุดแล้ว ลบออกหนึ่งรายการก่อน",
  },
} satisfies LocaleTranslation<typeof manageRecurrencesJa, "th">;
