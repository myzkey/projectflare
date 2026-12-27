import type { LocaleTranslation } from "@/shared/i18n";
import type { manageMilestonesJa } from "../ja";

export default {
  errors: {
    milestone_name_taken: "มีไมล์สโตนอื่นใช้ชื่อนี้แล้ว",
  },
} satisfies LocaleTranslation<typeof manageMilestonesJa, "th">;
