import type { LocaleTranslation } from "@/shared/i18n";
import type { memberPageJa } from "../ja";

export default {
  back: "조직 멤버로 돌아가기",
  profile: "프로필",
  joined: "{{date}}에 참여",
  openAccount: "개인 설정 열기",
  projects: "소속 프로젝트",
  projectsHelp: "내가 볼 수 있는 프로젝트 중 이 사람이 참여한 프로젝트입니다.",
  viaWorkspace: "조직의 {{role}}이므로 모든 프로젝트의 관리자입니다.",
  noProjects: "참여한 프로젝트가 없습니다.",
  openTasks: "담당 중인 작업 {{count}}개",
  showTasks: "담당 작업 보기",
  open: "열기",
  notFound: "이 사람은 조직의 멤버가 아닙니다.",
} satisfies LocaleTranslation<typeof memberPageJa, "ko">;
