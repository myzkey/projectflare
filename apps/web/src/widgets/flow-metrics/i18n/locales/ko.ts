import type { LocaleTranslation } from "@/shared/i18n";
import type { flowMetricsJa } from "../ja";

export default {
  title: "플로 지표",
  period: "집계 기간",
  lastDays: "{{count}}일",
  completed: "완료 수",
  completedHint: "기간 내에 완료된 작업",
  leadTime: "리드 타임 중앙값",
  leadTimeHint: "생성부터 완료까지",
  cycleTime: "사이클 타임 중앙값",
  cycleTimeHint: "착수부터 완료까지",
  rework: "재작업",
  reworkHint: "완료 후 되돌려진 횟수",
  timeInStatus: "상태별 체류 시간(합계)",
  throughput: "일별 완료 수",
  throughputDay: "{{date}}: {{count}}개 완료",
  noValue: "—",
  unknownStatus: "삭제된 상태",
  empty:
    "이 기간에 움직임이 있었던 작업이 없습니다. 지표는 작업 상태 변경 이력에서 집계합니다(이력 기록을 시작하기 전의 변경은 포함하지 않습니다).",
  loading: "집계하는 중…",
  duration: {
    minutes: "{{value}}분",
    hours: "{{value}}시간",
    days: "{{value}}일",
  },
} satisfies LocaleTranslation<typeof flowMetricsJa, "ko">;
