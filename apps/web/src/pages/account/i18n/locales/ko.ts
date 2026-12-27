import type { LocaleTranslation } from "@/shared/i18n";
import type { accountJa } from "../ja";

export default {
  leave: "나가기",
  leaveConfirm: "{{name}}에서 나가시겠습니까? 다시 초대받을 때까지 이 조직의 프로젝트를 열 수 없습니다.",
  leaveLastOwner: "이 조직의 유일한 소유자입니다. 먼저 다른 사람을 소유자로 지정하세요.",
} satisfies LocaleTranslation<typeof accountJa, "ko">;
