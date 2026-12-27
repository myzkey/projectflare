import type { LocaleTranslation } from "@/shared/i18n";
import type { linkTasksJa } from "../ja";

export default {
  title: "의존성",
  count: "의존성 {{count}}개",
  hint: "첫 번째 작업이 끝난 뒤 두 번째 작업을 시작합니다.",
  empty: "아직 의존성이 없습니다.",
  submit: "작업 연결",
  predecessor: "먼저 끝낼 작업",
  successor: "그다음 시작할 작업",
  sameTask: "서로 다른 작업을 선택하세요.",
} satisfies LocaleTranslation<typeof linkTasksJa, "ko">;
