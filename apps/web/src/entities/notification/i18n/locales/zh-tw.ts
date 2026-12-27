import type { LocaleTranslation } from "@/shared/i18n";
import type { notificationJa } from "../ja";

export default {
  activity: "最近更新",
  empty: "尚無更新。",
  event: {
    taskCreated: "建立了任務",
    taskCreatedBody: "建立了「{{task}}」。",
    commentAdded: "新增了留言",
    commentAddedBody: "{{author}} 在「{{task}}」留言。",
    webhookTaskCreated: "透過 Webhook 建立了任務",
    webhookTaskCreatedBody: "從 {{source}} 建立了「{{task}}」。",
    webhookCreatedTask: "{{source}} 的 Webhook 建立了一個任務。",
    githubIssueUpdated: "更新了 GitHub Issue",
    githubIssueSynced: "同步了 GitHub Issue",
    githubCommentSynced: "同步了 GitHub 留言",
    githubPullRequestUpdated: "GitHub PR 更新了任務",
    taskMoved: "已將「{{task}}」移至{{status}}。",
  },
} satisfies LocaleTranslation<typeof notificationJa, "zh-TW">;
