import type { LocaleTranslation } from "@/shared/i18n";
import type { notificationJa } from "../ja";

export default {
  activity: "آخر التحديثات",
  empty: "لا توجد تحديثات بعد.",
  event: {
    taskCreated: "تم إنشاء مهمة",
    taskCreatedBody: "تم إنشاء {{task}}.",
    commentAdded: "تمت إضافة تعليق على مهمة",
    commentAddedBody: "تعليق من {{author}} على {{task}}.",
    webhookTaskCreated: "تم إنشاء مهمة عبر Webhook",
    webhookTaskCreatedBody: "تم إنشاء {{task}} من {{source}}.",
    webhookCreatedTask: "أنشأ Webhook من {{source}} مهمة.",
    githubIssueUpdated: "تم تحديث مشكلة GitHub",
    githubIssueSynced: "تمت مزامنة مشكلة GitHub",
    githubCommentSynced: "تمت مزامنة تعليق GitHub",
    githubPullRequestUpdated: "حدّث طلب سحب GitHub المهمة المرتبطة",
    taskMoved: "نُقلت {{task}} إلى {{status}}.",
  },
} satisfies LocaleTranslation<typeof notificationJa, "ar">;
