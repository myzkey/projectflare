import type { LocaleTranslation } from "@/shared/i18n";
import type { ganttJa } from "../ja";

export default {
  title: "간트 차트",
  scale: {
    label: "표시 단위",
    day: "일",
    week: "주",
    month: "월",
  },
  today: "오늘",
  fitAll: "전체 기간에 맞추기",
  fitAllHint: "기간이 있는 작업이 모두 들어가는 표시 단위로 전환합니다",
  showToday: "오늘로 이동",
  showUndated: "기간 미설정도 표시",
  undated: "기간 미설정",
  empty: "기간이 설정된 작업이 없습니다. 시작일이나 마감일을 설정하면 표시됩니다.",
  datedCount: "{{total}}개 중 {{dated}}개에 기간 있음",
  dragHint: "막대를 끌면 기간을 옮기고, 양 끝을 끌면 시작일이나 마감일을 바꿀 수 있습니다.",
  dependencies: "의존성",
  columns: {
    task: "작업",
    start: "시작",
    due: "마감",
  },
  legend: "범례",
  weekend: "주말",
  previous: "이전 기간",
  next: "다음 기간",
  landscape: "가로 방향으로 보면 기간이 넓어집니다",
} satisfies LocaleTranslation<typeof ganttJa, "ko">;
