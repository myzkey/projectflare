import type { OtherLocaleTranslations } from "@/shared/i18n";
import type { manageMilestonesJa } from "./ja";

/** Locales besides ja and en: only what they translate; the rest falls back to English (errors: as in common's apiErrors). */
export const manageMilestonesOtherLocales = {
  ar: {
    errors: {
      milestone_name_taken: "يوجد معلم آخر بهذا الاسم.",
    },
  },
  de: {
    errors: {
      milestone_name_taken: "Ein anderer Meilenstein hat diesen Namen.",
    },
  },
  "es-419": {
    errors: {
      milestone_name_taken: "Otro hito tiene este nombre.",
    },
  },
  "es-ES": {
    errors: {
      milestone_name_taken: "Otro hito tiene este nombre.",
    },
  },
  eu: {
    errors: {
      milestone_name_taken: "Beste mugarri batek du izen hau.",
    },
  },
  fa: {
    errors: {
      milestone_name_taken: "نقطهٔ عطف دیگری با این نام وجود دارد.",
    },
  },
  fr: {
    errors: {
      milestone_name_taken: "Un autre jalon porte ce nom.",
    },
  },
  id: {
    errors: {
      milestone_name_taken: "Milestone lain sudah memakai nama ini.",
    },
  },
  ko: {
    errors: {
      milestone_name_taken: "같은 이름의 마일스톤이 있습니다.",
    },
  },
  nb: {
    errors: {
      milestone_name_taken: "En annen milepæl har dette navnet.",
    },
  },
  pl: {
    errors: {
      milestone_name_taken: "Inny kamień milowy ma tę nazwę.",
    },
  },
  "pt-BR": {
    errors: {
      milestone_name_taken: "Outro marco tem este nome.",
    },
  },
  th: {
    errors: {
      milestone_name_taken: "มีไมล์สโตนอื่นใช้ชื่อนี้แล้ว",
    },
  },
  "zh-CN": {
    errors: {
      milestone_name_taken: "已有同名的里程碑。",
    },
  },
  "zh-TW": {
    errors: {
      milestone_name_taken: "已有同名的里程碑。",
    },
  },
} as const satisfies OtherLocaleTranslations<typeof manageMilestonesJa>;
