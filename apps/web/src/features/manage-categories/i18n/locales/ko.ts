import type { LocaleTranslation } from "@/shared/i18n";
import type { manageCategoriesJa } from "../ja";

export default {
  title: "카테고리",
  description: "설계, 구현, 문서 등 작업의 종류입니다. 작업 편집 화면과 상세 화면에서 여기 있는 것 중에서 선택합니다.",
  empty: "아직 카테고리가 없습니다. 아래에서 추가하세요.",
  name: "이름",
  color: "색상",
  tasks: "작업 {{count}}개",
  noTasks: "작업 없음",
  add: "카테고리 추가",
  newName: "새 카테고리(예: 설계)",
  remove: "{{name}} 삭제",
  removeConfirm: "한 번 더 누르면 삭제합니다. 작업은 남고 카테고리 없음이 됩니다.",
  readOnly: "카테고리는 편집자 이상인 멤버만 변경할 수 있습니다.",
  errors: {
    category_name_required: "이름을 입력하세요.",
    category_name_too_long: "이름은 60자 이내로 입력하세요.",
    category_name_taken: "같은 이름의 카테고리가 있습니다.",
    category_color_invalid: "색상 형식이 올바르지 않습니다.",
    failed: "저장하지 못했습니다.",
  },
} satisfies LocaleTranslation<typeof manageCategoriesJa, "ko">;
