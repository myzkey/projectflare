import type { LocaleTranslation } from "@/shared/i18n";
import type { joinJa } from "../ja";

export default {
  inviteTitle: "{{workspace}} 초대",
  invitedBy: "{{name}} 님이 초대했습니다.",
  details: "{{email}}(으)로, {{role}} 역할로 참여합니다.",
  project: "프로젝트 “{{name}}”에는 {{role}}(으)로 참여합니다.",
  accept: "초대 수락",
  joined: "참여했습니다.",
  open: "열기",
  accepting: "참여하는 중…",
  invalid: "이 초대는 사용할 수 없습니다",
  invalidHelp: "만료되었거나 취소되었거나 이미 사용되었습니다. 초대한 사람에게 다시 보내 달라고 요청하세요.",
  mismatch: "이 초대는 {{email}} 앞으로 보낸 것입니다. 해당 이메일 주소로 다시 로그인하세요.",
  signedInAs: "{{email}}(으)로 로그인됨",
  noAccessTitle: "아직 조직에 참여하지 않았습니다",
  noAccessHelp:
    "ProjectFlare는 초대제입니다. 조직 관리자에게 이 이메일 주소로 초대해 달라고 요청하세요. 초대를 받은 뒤 페이지를 다시 열면 참여할 수 있습니다.",
  reload: "새로고침",
  setupTitle: "Cloudflare Access를 설정하세요",
  setupHelp:
    "배포는 완료되었습니다. 누가 로그인했는지 확인하기 위해 ProjectFlare는 Cloudflare Access 뒤에서 동작합니다. 설정이 끝날 때까지는 아무도 로그인할 수 없습니다.",
  setupAccessApp:
    "Cloudflare 대시보드의 Zero Trust → Access → Applications에서 {{host}}에 대한 셀프 호스팅 애플리케이션을 추가하고, 팀의 이메일 주소 등을 허용하는 정책을 붙이세요.",
  setupVariables:
    "Workers & Pages → 이 Worker → Settings → Variables and Secrets에 ACCESS_TEAM_DOMAIN(예: acme.cloudflareaccess.com)과 ACCESS_AUD(애플리케이션의 Application Audience (AUD) Tag)를 추가하세요.",
  setupSignIn: "이 페이지를 새로고침해 로그인하세요. 처음 로그인한 사람이 조직의 소유자가 됩니다.",
  setupGuide: "설정 안내 보기",
} satisfies LocaleTranslation<typeof joinJa, "ko">;
