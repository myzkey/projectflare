import type { LocaleTranslation } from "@/shared/i18n";
import type { manageMilestonesJa } from "../ja";

export default {
  errors: {
    milestone_name_taken: "En annen milepæl har dette navnet.",
  },
} satisfies LocaleTranslation<typeof manageMilestonesJa, "nb">;
