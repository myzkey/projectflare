import type { LocaleTranslation } from "@/shared/i18n";
import type { projectSettingsNavJa } from "../ja";

export default {
  title: "프로젝트 설정",
  breadcrumb: "현재 위치",
  overview: "개요",
  tabs: {
    general: "일반",
    milestones: "마일스톤",
    categories: "카테고리",
    templates: "템플릿",
    recurrences: "반복",
    members: "멤버",
    integrations: "연동",
    plugins: "플러그인",
    statuses: "상태",
    import: "가져오기",
    export: "내보내기",
  },
} satisfies LocaleTranslation<typeof projectSettingsNavJa, "ko">;
