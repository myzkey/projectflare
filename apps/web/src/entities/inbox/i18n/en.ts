import type { TranslationOf } from "@/shared/i18n";
import type { inboxJa } from "./ja";

export const inboxEn = {
  unread: "Unread",
  action: {
    assigned: "{{actor}} assigned {{task}} to you",
    commented: "{{actor}} commented on {{task}}",
    mentioned: "{{actor}} mentioned you in {{task}}",
  },
  someone: "An automation",
  assignedByAutomation: "An automation assigned {{task}} to you",
  aTask: "a task",
  time: {
    justNow: "just now",
  },
  markRead: "Mark as read",
  markUnread: "Mark as unread",
  markAllRead: "Mark all as read",
} as const satisfies TranslationOf<typeof inboxJa>;
