import type { LocaleTranslation } from "@/shared/i18n";
import type { inboxPageJa } from "../ja";

export default {
  tabs: { notifications: "알림", announcements: "공지" },
  list: "알림 목록",
  show: "표시",
  all: "전체",
  unread: "읽지 않음",
  unreadCount: "읽지 않음 {{count}}개",
  help: "나에게 할당된 작업, 담당 작업에 달린 댓글, @멘션이 도착합니다. 댓글에서 “@” 뒤에 이름(또는 이메일 주소의 @ 앞부분)을 쓰면 멘션할 수 있습니다.",
  empty: "아직 알림이 없습니다. 작업이 할당되거나 멘션되면 여기에 표시됩니다.",
  emptyUnread: "읽지 않은 알림이 없습니다.",
  showMore: "더 보기",
} satisfies LocaleTranslation<typeof inboxPageJa, "ko">;
