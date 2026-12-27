import type { LocaleTranslation } from "@/shared/i18n";
import type { inboxJa } from "../ja";

export default {
  title: "알림",
  unread: "읽지 않음",
  action: {
    assigned: "{{actor}} 님이 {{task}} 작업을 나에게 할당했습니다",
    commented: "{{actor}} 님이 {{task}} 작업에 댓글을 남겼습니다",
    mentioned: "{{actor}} 님이 {{task}} 작업에서 나를 멘션했습니다",
  },
  someone: "자동화",
  aTask: "작업",
  time: {
    justNow: "방금",
  },
  markRead: "읽음으로 표시",
  markUnread: "읽지 않음으로 표시",
  markAllRead: "모두 읽음으로 표시",
} satisfies LocaleTranslation<typeof inboxJa, "ko">;
