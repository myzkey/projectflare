import type { LocaleTranslation } from "@/shared/i18n";
import type { notificationJa } from "../ja";

export default {
  activity: "อัปเดตล่าสุด",
  empty: "ยังไม่มีอัปเดต",
  event: {
    taskCreated: "สร้างงานแล้ว",
    taskCreatedBody: "สร้าง {{task}} แล้ว",
    commentAdded: "เพิ่มความคิดเห็นในงานแล้ว",
    commentAddedBody: "{{author}} แสดงความคิดเห็นใน {{task}}",
    webhookTaskCreated: "สร้างงานจาก Webhook แล้ว",
    webhookTaskCreatedBody: "สร้าง {{task}} จาก {{source}} แล้ว",
    webhookCreatedTask: "Webhook ของ {{source}} สร้างงานแล้ว",
    githubIssueUpdated: "อัปเดต GitHub Issue แล้ว",
    githubIssueSynced: "ซิงค์ GitHub Issue แล้ว",
    githubCommentSynced: "ซิงค์ความคิดเห็นจาก GitHub แล้ว",
    githubPullRequestUpdated: "GitHub PR อัปเดตงานที่ลิงก์ไว้แล้ว",
    taskMoved: "ย้าย {{task}} ไปที่ {{status}} แล้ว",
  },
} satisfies LocaleTranslation<typeof notificationJa, "th">;
