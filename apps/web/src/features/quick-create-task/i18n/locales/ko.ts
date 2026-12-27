import type { LocaleTranslation } from "@/shared/i18n";
import type { quickCreateTaskJa } from "../ja";

export default {
  title: "빠른 추가",
  taskTitle: "작업 제목",
  project: "프로젝트",
  details: "담당자와 마감일",
  keepOpen: "계속 추가",
  create: "추가",
  openForm: "상세 양식으로 열기",
  created: "{{key}}을(를) 만들었습니다",
  noProject: "작업을 만들 수 있는 프로젝트가 없습니다.",
} satisfies LocaleTranslation<typeof quickCreateTaskJa, "ko">;
