import type { LocaleTranslation } from "@/shared/i18n";
import type { manageMilestonesJa } from "../ja";

export default {
  errors: {
    milestone_name_taken: "已有同名的里程碑。",
  },
} satisfies LocaleTranslation<typeof manageMilestonesJa, "zh-TW">;
