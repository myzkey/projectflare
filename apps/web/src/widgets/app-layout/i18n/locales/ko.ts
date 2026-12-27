import type { LocaleTranslation } from "@/shared/i18n";
import type { layoutJa } from "../ja";

export default {
  signedIn: "로그인됨",
  noWorkspace: "조직 없음",
  noProject: "프로젝트 만들기",
  nav: {
    overview: "개요",
    plan: "간트 차트",
    wiki: "위키",
    integrations: "연동",
    plugins: "플러그인",
  },
  pwa: {
    offline: "오프라인입니다. 다시 연결되면 최신 데이터를 가져옵니다.",
    updateAvailable: "새 버전을 사용할 수 있습니다.",
    updateNow: "업데이트",
  },
} satisfies LocaleTranslation<typeof layoutJa, "ko">;
