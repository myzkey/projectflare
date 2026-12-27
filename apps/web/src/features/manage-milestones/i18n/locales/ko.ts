import type { LocaleTranslation } from "@/shared/i18n";
import type { manageMilestonesJa } from "../ja";

export default {
  errors: {
    milestone_name_taken: "같은 이름의 마일스톤이 있습니다.",
  },
} satisfies LocaleTranslation<typeof manageMilestonesJa, "ko">;
