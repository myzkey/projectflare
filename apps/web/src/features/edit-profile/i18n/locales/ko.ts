import type { LocaleTranslation } from "@/shared/i18n";
import type { editProfileJa } from "../ja";

export default {
  title: "프로필",
  name: "표시 이름",
  nameHint: "작업 담당자, 댓글, 멤버 목록에 표시되는 이름입니다.",
  email: "이메일",
  emailHint: "Cloudflare Access로 로그인한 이메일 주소입니다. 여기서는 변경할 수 없습니다.",
  saved: "프로필을 저장했습니다.",
  invalidName: "표시 이름은 1~80자로 입력하세요.",
} satisfies LocaleTranslation<typeof editProfileJa, "ko">;
