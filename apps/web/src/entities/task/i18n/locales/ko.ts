import type { LocaleTranslation } from "@/shared/i18n";
import type { taskJa } from "../ja";

export default {
  status: {
    todo: "할 일",
    in_progress: "진행 중",
    review: "검토",
    done: "완료",
    archived: "보관됨",
  },
  priority: {
    low: "낮음",
    medium: "보통",
    high: "높음",
    urgent: "긴급",
  },
  filter: {
    open: "열림",
    review: "검토",
    done: "완료",
    overdue: "기한 초과",
  },
  tasks: "작업",
  count: "{{count}}개 작업",
  field: {
    assignee: "담당자",
    category: "카테고리",
    milestone: "마일스톤",
    parent: "상위 작업",
    tags: "태그",
    description: "설명",
  },
  noDescription: "설명 없음",
  empty: "작업 없음",
  noParent: "상위 작업 없음",
} satisfies LocaleTranslation<typeof taskJa, "ko">;
