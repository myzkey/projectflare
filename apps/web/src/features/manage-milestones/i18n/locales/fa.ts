import type { LocaleTranslation } from "@/shared/i18n";
import type { manageMilestonesJa } from "../ja";

export default {
  errors: {
    milestone_name_taken: "نقطهٔ عطف دیگری با این نام وجود دارد.",
  },
} satisfies LocaleTranslation<typeof manageMilestonesJa, "fa">;
