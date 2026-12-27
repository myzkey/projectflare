import type { LocaleTranslation } from "@/shared/i18n";
import type { manageMilestonesJa } from "../ja";

export default {
  errors: {
    milestone_name_taken: "يوجد معلم آخر بهذا الاسم.",
  },
} satisfies LocaleTranslation<typeof manageMilestonesJa, "ar">;
