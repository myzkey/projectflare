import type { LocaleTranslation } from "@/shared/i18n";
import type { notificationJa } from "../ja";

export default {
  activity: "Pembaruan terbaru",
  empty: "Belum ada pembaruan.",
  event: {
    taskCreated: "Tugas dibuat",
    taskCreatedBody: "{{task}} telah dibuat.",
    commentAdded: "Komentar tugas ditambahkan",
    commentAddedBody: "{{author}} mengomentari {{task}}.",
    webhookTaskCreated: "Tugas dibuat dari webhook",
    webhookTaskCreatedBody: "{{task}} dibuat dari {{source}}.",
    webhookCreatedTask: "Webhook {{source}} membuat sebuah tugas.",
    githubIssueUpdated: "Issue GitHub diperbarui",
    githubIssueSynced: "Issue GitHub disinkronkan",
    githubCommentSynced: "Komentar GitHub disinkronkan",
    githubPullRequestUpdated: "PR GitHub memperbarui tugas yang terhubung",
    taskMoved: "{{task}} dipindahkan ke {{status}}.",
  },
} satisfies LocaleTranslation<typeof notificationJa, "id">;
