import type { LocaleTranslation } from "@/shared/i18n";
import type { integrationsJa } from "../ja";

export default {
  eventCount: "{{count}}개 이벤트",
  owner: "소유자",
  repo: "저장소",
  linkRepository: "저장소 연결",
  endpointCount: "{{count}}개 엔드포인트",
  endpointName: "엔드포인트 이름",
  source: "소스",
  createEndpoint: "엔드포인트 만들기",
  notifications: "알림",
  automations: "자동화",
  channelName: "채널 이름",
  targetUrl: "대상 URL",
  addChannel: "채널 추가",
  newToken: "새 토큰: {{token}} / {{endpoint}}",
  hidden: "숨김",
  deleteRepository: "저장소 해제",
  deleteRepositoryConfirm:
    "{{name}}을(를) 이 조직에서 해제할까요? 웹훅이 더 이상 프로젝트를 바꾸지 않으며, 다른 조직이 연결할 수 있게 됩니다.",
  organizationWebhook: "조직 웹훅",
  organizationWebhookHelp:
    "GitHub 저장소(또는 GitHub 조직)의 웹훅에 이 URL과 secret을 입력하세요(content type은 application/json). 이 URL로 온 이벤트는 이 조직의 저장소만 바꿉니다.",
  payloadUrl: "Payload URL",
  webhookSecret: "Secret",
  webhookSecretOnce: "지금 복사하세요: 이 secret은 다시 표시되지 않습니다.",
  webhookSecretCreated: "{{date}}에 생성됨(secret은 생성할 때만 표시됩니다)",
  emptyOrganizationWebhook: "아직 조직 웹훅 secret이 없습니다.",
  createWebhookSecret: "Secret 만들기",
  rotateWebhookSecret: "새 secret 만들기",
  rotateWebhookSecretConfirm: "새 secret을 만들까요? 현재 secret은 즉시 작동하지 않으니 GitHub에서도 바꿔 주세요.",
} satisfies LocaleTranslation<typeof integrationsJa, "ko">;
