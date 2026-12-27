import type { LocaleTranslation } from "@/shared/i18n";
import type { roadmapJa } from "../ja";

export default {
  title: "로드맵",
  expandAll: "모두 펼치기",
  collapseAll: "모두 접기",
  projectCount: "프로젝트 {{count}}개",
  noProjects: "표시할 프로젝트가 없습니다.",
  truncated: "작업이 많아 일부 작업은 표시되지 않았습니다.",
  unscheduled: "기간 없음",
  archivedCount: "보관됨 {{count}}개",
  columns: {
    project: "프로젝트",
    state: "상태",
    progress: "진행률",
  },
  state: {
    done: "완료",
    late: "지연",
    atRisk: "주의 필요",
    notStarted: "시작 전",
    onTrack: "순조로움",
  },
  legend: {
    label: "범례",
    progress: "진행률",
    milestone: "마일스톤",
  },
} satisfies LocaleTranslation<typeof roadmapJa, "ko">;
