import type { LocaleTranslation } from "@/shared/i18n";
import type { pluginsJa } from "../ja";

export default {
  catalog: "플러그인 카탈로그",
  availableCount: "{{count}}개 사용 가능",
  installedPlugins: "설치된 플러그인",
  enabledCount: "{{count}}개 활성화됨",
  installed: "설치됨",
  notInstalled: "설치되지 않음",
  install: "설치",
  enable: "활성화",
  disable: "비활성화",
  enabled: "활성화됨",
  disabled: "비활성화됨",
  runStatus: "실행 상태",
  routeResult: "라우트 결과",
  noRouteResult: "플러그인 라우트를 실행하면 응답을 확인할 수 있습니다.",
  capabilities: "권한",
  hookCount: "훅 {{count}}개",
  routeCount: "라우트 {{count}}개",
  storageCount: "저장소 {{count}}개",
  noneInstalled: "설치한 플러그인이 여기에 표시됩니다.",
  adminsOnly: "플러그인 설치와 켜기·끄기는 조직의 소유자와 관리자만 할 수 있습니다.",
} satisfies LocaleTranslation<typeof pluginsJa, "ko">;
