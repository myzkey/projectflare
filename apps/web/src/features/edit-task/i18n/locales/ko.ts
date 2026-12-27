import type { LocaleTranslation } from "@/shared/i18n";
import type { editTaskJa } from "../ja";

export default {
  newTask: "새 작업",
  editTask: "작업 편집",
  create: "작업 추가",
  taskTitle: "작업 제목",
  dueBeforeStart: "마감일은 시작일과 같거나 이후여야 합니다.",
  copySuffix: " (사본)",
  draftFound: "{{date}}에 저장하지 않은 입력이 있습니다.",
  draftFoundConflict: "{{date}}에 저장하지 않은 입력이 있습니다. 그 뒤로 다른 사람이 작업을 변경했습니다.",
  restoreDraft: "입력 복원",
  discardDraft: "버리기",
  template: "템플릿",
  noTemplate: "사용 안 함",
  replaceWithTemplate: "입력 중인 내용을 템플릿 값으로 바꿀까요?",
  replace: "바꾸기",
} satisfies LocaleTranslation<typeof editTaskJa, "ko">;
