import type { LocaleTranslation } from "@/shared/i18n";
import type { bulkEditTasksJa } from "../ja";

export default {
  select: "“{{title}}” 선택",
  selectAll: "표시 중인 작업 모두 선택",
  bar: "선택한 작업 일괄 변경",
  selected: "{{count}}개 선택됨",
  clear: "선택 해제",
  status: "상태",
  priority: "우선순위",
  assignee: "담당자",
  due: "마감일",
  choose: "변경…",
  updated: "작업 {{count}}개를 업데이트했습니다",
} satisfies LocaleTranslation<typeof bulkEditTasksJa, "ko">;
