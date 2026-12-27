import type { LocaleTranslation } from "@/shared/i18n";
import type { manageMilestonesJa } from "../ja";

export default {
  title: "마일스톤",
  description:
    "릴리스나 리뷰처럼 프로젝트가 목표로 하는 지점입니다. 작업을 마일스톤에 넣으면 개요와 간트 차트에서 진행 상황을 볼 수 있습니다.",
  empty: "아직 마일스톤이 없습니다. 아래에서 추가하세요.",
  name: "이름",
  due: "마감일",
  tasks: "작업 {{done}} / {{total}} 완료",
  noTasks: "작업 없음",
  add: "마일스톤 추가",
  newName: "새 마일스톤(예: 베타 릴리스)",
  remove: "{{name}} 삭제",
  removeConfirm: "한 번 더 누르면 삭제합니다. 작업은 남고 마일스톤 없음이 됩니다.",
  readOnly: "마일스톤은 편집자 이상인 멤버만 변경할 수 있습니다.",
  errors: {
    milestone_name_required: "이름을 입력하세요.",
    milestone_name_too_long: "이름은 120자 이내로 입력하세요.",
    milestone_name_taken: "같은 이름의 마일스톤이 있습니다.",
    milestone_due_invalid: "마감일 형식이 올바르지 않습니다.",
    failed: "저장하지 못했습니다.",
  },
} satisfies LocaleTranslation<typeof manageMilestonesJa, "ko">;
