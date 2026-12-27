import type { LocaleTranslation } from "@/shared/i18n";
import type { taskStatusesJa } from "../ja";

export default {
  title: "상태",
  count: "{{count}}개 상태",
  name: "상태 이름",
  color: "상태 색상",
  position: "위치",
  new: "새 상태",
  done: "완료",
} satisfies LocaleTranslation<typeof taskStatusesJa, "ko">;
