import type { LocaleTranslation } from "@/shared/i18n";
import type { projectJa } from "../ja";

export default {
  new: "새 프로젝트",
  details: "기본 정보",
  name: "프로젝트 이름",
  slug: "URL",
  slugHelp: "{{path}}에서 열 수 있습니다.",
  slugRule: "영문 소문자, 숫자, 하이픈으로 50자 이내입니다(하이픈으로 시작하거나 끝날 수 없습니다).",
  slugTaken: "다른 프로젝트가 이미 이 URL을 쓰고 있습니다.",
  description: "설명",
  startsOn: "시작일",
  dueOn: "종료일",
  members: "멤버",
  membersHelp: "이 프로젝트의 관리자가 됩니다. 함께 참여할 사람과 역할을 선택하세요.",
  noOneElse: "조직에 아직 다른 멤버가 없습니다. 나중에 초대할 수 있습니다.",
  workspaceRole: "조직 {{role}}",
  adminEverywhere: "모든 프로젝트의 관리자",
  notAdded: "추가 안 함",
  create: "프로젝트 만들기",
  created: "{{name}}을(를) 만들었습니다.",
  adminsOnly: "프로젝트는 조직의 소유자와 관리자만 만들 수 있습니다.",
} satisfies LocaleTranslation<typeof projectJa, "ko">;
