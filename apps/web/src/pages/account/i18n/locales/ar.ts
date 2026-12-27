import type { LocaleTranslation } from "@/shared/i18n";
import type { accountJa } from "../ja";

export default {
  leave: "مغادرة",
  leaveConfirm: "هل تريد مغادرة {{name}}؟ لن تتمكن من فتح مشاريعها حتى يدعوك أحد مجددًا.",
  leaveLastOwner: "أنت المالك الوحيد لهذه المؤسسة. اجعل شخصًا آخر مالكًا أولًا.",
} satisfies LocaleTranslation<typeof accountJa, "ar">;
