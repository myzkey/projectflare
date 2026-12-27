import type { LocaleTranslation } from "@/shared/i18n";
import type { manageRecurrencesJa } from "../ja";

export default {
  errors: {
    recurrence_limit_reached: "이 프로젝트의 반복 작업 수가 한도에 도달했습니다. 먼저 하나를 삭제하세요.",
  },
} satisfies LocaleTranslation<typeof manageRecurrencesJa, "ko">;
