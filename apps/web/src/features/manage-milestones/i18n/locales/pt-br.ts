import type { LocaleTranslation } from "@/shared/i18n";
import type { manageMilestonesJa } from "../ja";

export default {
  errors: {
    milestone_name_taken: "Outro marco tem este nome.",
  },
} satisfies LocaleTranslation<typeof manageMilestonesJa, "pt-BR">;
