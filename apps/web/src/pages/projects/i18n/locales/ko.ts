import type { LocaleTranslation } from "@/shared/i18n";
import type { projectsPageJa } from "../ja";

export default {
  roadmap: "로드맵",
  roadmapDescription: "프로젝트 {{count}}개의 기간과 마일스톤",
  all: "모든 프로젝트",
  open: "미완료 {{count}}",
  behind: "지연 있음",
  onTrack: "순조로움",
  arrange: "순서 변경",
  doneArranging: "완료",
  moveUp: "위로",
  moveDown: "아래로",
  resetOrder: "기본 순서로 되돌리기",
  empty: "아직 프로젝트가 없습니다.",
} satisfies LocaleTranslation<typeof projectsPageJa, "ko">;
