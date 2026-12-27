import type { LocaleTranslation } from "@/shared/i18n";
import type { manageMilestonesJa } from "../ja";

export default {
  errors: {
    milestone_name_taken: "Ein anderer Meilenstein hat diesen Namen.",
  },
} satisfies LocaleTranslation<typeof manageMilestonesJa, "de">;
