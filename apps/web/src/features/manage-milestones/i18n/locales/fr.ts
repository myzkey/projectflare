import type { LocaleTranslation } from "@/shared/i18n";
import type { manageMilestonesJa } from "../ja";

export default {
  errors: {
    milestone_name_taken: "Un autre jalon porte ce nom.",
  },
} satisfies LocaleTranslation<typeof manageMilestonesJa, "fr">;
