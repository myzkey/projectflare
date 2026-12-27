import type { LocaleTranslation } from "@/shared/i18n";
import type { manageMilestonesJa } from "../ja";

export default {
  errors: {
    milestone_name_taken: "Inny kamień milowy ma tę nazwę.",
  },
} satisfies LocaleTranslation<typeof manageMilestonesJa, "pl">;
