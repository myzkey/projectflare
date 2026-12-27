import type { LocaleTranslation } from "@/shared/i18n";
import type { exportProjectJa } from "../ja";

export default {
  title: "내보내기",
  description:
    "이 프로젝트의 데이터를 ZIP으로 다운로드합니다. 작업(CSV와 JSON), 댓글, 변경 이력, 위키(Markdown), 멤버, 설정이 들어 있습니다.",
  withFiles: "첨부 파일도 포함",
  download: "ZIP 다운로드",
  working: "내보내는 중…",
  progress: "{{kind}} {{done}} / {{total}}",
  done: "{{name}}을(를) 다운로드했습니다",
  failed: "내보내지 못했습니다",
} satisfies LocaleTranslation<typeof exportProjectJa, "ko">;
