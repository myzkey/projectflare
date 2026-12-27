import type { LocaleTranslation } from "@/shared/i18n";
import type { notificationJa } from "../ja";

export default {
  activity: "به‌روزرسانی‌های اخیر",
  empty: "هنوز به‌روزرسانی‌ای نیست.",
  event: {
    taskCreated: "وظیفه ایجاد شد",
    taskCreatedBody: "{{task}} ایجاد شد.",
    commentAdded: "دیدگاهی به وظیفه افزوده شد",
    commentAddedBody: "{{author}} روی {{task}} دیدگاه گذاشت.",
    webhookTaskCreated: "وظیفه از Webhook ایجاد شد",
    webhookTaskCreatedBody: "{{task}} از {{source}} ایجاد شد.",
    webhookCreatedTask: "یک Webhook از {{source}} وظیفه‌ای ایجاد کرد.",
    githubIssueUpdated: "Issue در GitHub به‌روز شد",
    githubIssueSynced: "Issue در GitHub همگام شد",
    githubCommentSynced: "دیدگاه GitHub همگام شد",
    githubPullRequestUpdated: "PR در GitHub وظیفهٔ پیوندشده را به‌روز کرد",
    taskMoved: "{{task}} به {{status}} منتقل شد.",
  },
} satisfies LocaleTranslation<typeof notificationJa, "fa">;
