import type { LocaleTranslation } from "@/shared/i18n";
import type { manageMilestonesJa } from "../ja";

export default {
  errors: {
    milestone_name_taken: "Otro hito tiene este nombre.",
  },
} satisfies LocaleTranslation<typeof manageMilestonesJa, "es-419">;
