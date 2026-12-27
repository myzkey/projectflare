import type { LocaleTranslation } from "@/shared/i18n";
import type { projectMembersJa } from "../ja";

export default {
  title: "프로젝트 멤버",
  help: "조직의 소유자와 관리자는 모든 프로젝트의 관리자입니다.",
  workspaceAdmin: "조직 {{role}}",
  add: "멤버 추가",
  notInOrganization: "아직 조직에 없는 사람은 조직에 초대하면 추가할 수 있습니다.",
  askAdmin: "아직 조직에 없는 사람을 추가하려면 조직 관리자에게 초대를 요청하세요.",
  inviteToOrganization: "조직에 초대",
  person: "추가할 사람",
  addButton: "추가",
  noOneToAdd: "조직의 멤버가 모두 이 프로젝트에 참여하고 있습니다.",
  added: "{{name}}을(를) 추가했습니다.",
  removeConfirm: "{{name}}을(를) 이 프로젝트에서 제외할까요?",
  removeHint: "{{name}}을(를) 이 프로젝트에서 제외(조직에는 남음)",
  removed: "{{name}}을(를) 프로젝트에서 제외했습니다.",
  roles: "역할별 권한",
} satisfies LocaleTranslation<typeof projectMembersJa, "ko">;
