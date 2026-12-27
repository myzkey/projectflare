import type { LocaleTranslation } from "@/shared/i18n";
import type { manageRecurrencesJa } from "../ja";

export default {
  errors: {
    recurrence_limit_reached: "يحتوي هذا المشروع بالفعل على الحد الأقصى من المهام المتكررة. احذف واحدة أولًا.",
  },
} satisfies LocaleTranslation<typeof manageRecurrencesJa, "ar">;
