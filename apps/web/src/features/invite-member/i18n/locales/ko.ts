import type { LocaleTranslation } from "@/shared/i18n";
import type { inviteMemberJa } from "../ja";

export default {
  open: "멤버 초대",
  title: "조직에 멤버 초대",
  project: "참여할 프로젝트(선택)",
  noProject: "없음(조직에만 초대)",
  email: "초대할 이메일 주소",
  send: "초대 보내기",
  sent: "{{email}}에 초대 메일을 보냈습니다.",
  added: "{{email}}을(를) 프로젝트에 추가했습니다.",
  notSent: "메일을 보내지 않았습니다. 다음 링크를 {{email}}에 보내세요({{date}}까지 유효).",
  link: "초대 링크",
  copy: "복사",
  copied: "초대 링크를 복사했습니다.",
  hint: "초대받은 사람은 이 이메일 주소로 로그인하면 참여할 수 있습니다. 단, 먼저 Cloudflare Access 정책에서 이 주소나 도메인의 로그인을 허용해야 합니다.",
  accessGuide: "Access에서 허용하는 방법",
} satisfies LocaleTranslation<typeof inviteMemberJa, "ko">;
