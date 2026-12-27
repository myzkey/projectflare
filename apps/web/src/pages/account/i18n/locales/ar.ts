import type { LocaleTranslation } from "@/shared/i18n";
import type { accountJa } from "../ja";

export default {
  title: "الإعدادات الشخصية",
  display: "العرض",
  language: "اللغة",
  languageHint: "لغة التطبيق في هذا المتصفح.",
  memberships: "العضويات",
  membershipsHelp: "المؤسسة والمشاريع التي تنتمي إليها، ودورك في كل منها.",
  organization: "المؤسسة",
  projects: "المشاريع",
  open: "فتح",
  leave: "مغادرة",
  leaveConfirm: "هل تريد مغادرة {{name}}؟ لن تتمكن من فتح مشاريعها حتى يدعوك أحد مجددًا.",
  leaveLastOwner: "أنت المالك الوحيد لهذه المؤسسة. اجعل شخصًا آخر مالكًا أولًا.",
} satisfies LocaleTranslation<typeof accountJa, "ar">;
