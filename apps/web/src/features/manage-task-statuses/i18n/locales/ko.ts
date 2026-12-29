import type { LocaleTranslation } from "@/shared/i18n";
import type { taskStatusesJa } from "../ja";

export default {
  title: "상태",
  name: "상태 이름",
  color: "상태 색상",
  new: "새 상태",
  done: "완료",
  review: "검토",
  help: "보드의 열로, 작업의 진행 상황을 나타냅니다. 위에서부터 차례로 보드의 왼쪽부터 놓입니다. “완료”로 표시한 상태에 있는 작업은 진행률에서 완료로 계산되며, “미완료” 필터와 기한 초과 대상에서 빠집니다. “검토”로 표시한 상태에 있는 작업은 “검토” 필터에 표시됩니다.",
  drag: "끌어서 {{name}} 순서 변경",
  moveUp: "{{name}} 위로 이동",
  moveDown: "{{name}} 아래로 이동",
  add: "상태 추가",
  errors: {
    nameTaken: "같은 이름의 상태가 있습니다. 다른 이름을 입력하세요.",
    failed: "상태를 저장하지 못했습니다. 다시 시도하세요.",
  },
} satisfies LocaleTranslation<typeof taskStatusesJa, "ko">;
