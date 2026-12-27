import type { LocaleTranslation } from "@/shared/i18n";
import type { manageMilestonesJa } from "../ja";

export default {
  errors: {
    milestone_name_taken: "Milestone lain sudah memakai nama ini.",
  },
} satisfies LocaleTranslation<typeof manageMilestonesJa, "id">;
