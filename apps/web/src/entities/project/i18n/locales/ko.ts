import type { LocaleTranslation } from "@/shared/i18n";
import type { projectJa } from "../ja";

export default {
  name: "프로젝트 이름",
  description: "설명",
  create: "프로젝트 만들기",
} satisfies LocaleTranslation<typeof projectJa, "ko">;
