import type { LocaleTranslation } from "@/shared/i18n";
import type { taskListJa } from "../ja";

export default {
  search: "작업 검색",
  searchPlaceholder: "이 프로젝트에서 검색",
  noMatches: "조건에 맞는 작업이 없습니다.",
  notSet: "미설정",
  unassigned: "미할당",
  previousMonth: "이전 달",
  nextMonth: "다음 달",
  previousWeek: "이전 주",
  nextWeek: "다음 주",
  today: "오늘",
  calendarRange: "표시 기간",
  month: "월",
  week: "주",
  moreTasks: "외 {{count}}개",
  openDay: "{{date}}의 작업({{count}}개)을 목록으로 보기",
  noTasksOnDay: "이날의 작업이 없습니다.",
  noTasksThisMonth: "이번 달에 마감일이나 시작일이 있는 작업이 없습니다.",
  noTasksThisWeek: "이번 주에 마감일이나 시작일이 있는 작업이 없습니다.",
  undatedHidden: "마감일도 시작일도 없는 작업 {{count}}개는 표시하지 않았습니다.",
} satisfies LocaleTranslation<typeof taskListJa, "ko">;
