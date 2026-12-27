import type { LocaleTranslation } from "@/shared/i18n";
import type { commandPaletteJa } from "../ja";

export default {
  label: "검색·이동",
  placeholder: "프로젝트, 작업, 페이지 검색",
  empty: "일치하는 항목이 없습니다",
  pages: "페이지",
  projects: "프로젝트",
  tasks: "작업",
  myTasks: "내 작업",
  roadmap: "로드맵",
  inbox: "알림",
  settings: "조직 설정",
  account: "개인 설정",
  newTask: "새 작업",
} satisfies LocaleTranslation<typeof commandPaletteJa, "ko">;
