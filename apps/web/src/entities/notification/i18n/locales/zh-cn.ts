import type { LocaleTranslation } from "@/shared/i18n";
import type { notificationJa } from "../ja";

export default {
  activity: "最近更新",
  empty: "暂无更新。",
  event: {
    taskCreated: "创建了任务",
    taskCreatedBody: "创建了“{{task}}”。",
    commentAdded: "添加了评论",
    commentAddedBody: "{{author}} 评论了“{{task}}”。",
    webhookTaskCreated: "通过 Webhook 创建了任务",
    webhookTaskCreatedBody: "从 {{source}} 创建了“{{task}}”。",
    webhookCreatedTask: "{{source}} 的 Webhook 创建了一个任务。",
    githubIssueUpdated: "更新了 GitHub Issue",
    githubIssueSynced: "同步了 GitHub Issue",
    githubCommentSynced: "同步了 GitHub 评论",
    githubPullRequestUpdated: "GitHub PR 更新了任务",
    taskMoved: "已将“{{task}}”移至{{status}}。",
  },
} satisfies LocaleTranslation<typeof notificationJa, "zh-CN">;
