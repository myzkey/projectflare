import type { LocaleTranslation } from "@/shared/i18n";
import type { notificationJa } from "../ja";

export default {
  activity: "최근 업데이트",
  empty: "아직 업데이트가 없습니다.",
  event: {
    taskCreated: "작업 생성",
    taskCreatedBody: "“{{task}}” 작업을 만들었습니다.",
    commentAdded: "댓글 추가",
    commentAddedBody: "{{author}} 님이 “{{task}}”에 댓글을 남겼습니다.",
    webhookTaskCreated: "Webhook으로 작업 생성",
    webhookTaskCreatedBody: "{{source}}에서 “{{task}}” 작업을 만들었습니다.",
    webhookCreatedTask: "{{source}} Webhook이 작업을 만들었습니다.",
    githubIssueUpdated: "GitHub 이슈 업데이트",
    githubIssueSynced: "GitHub 이슈 동기화",
    githubCommentSynced: "GitHub 댓글 동기화",
    githubPullRequestUpdated: "GitHub PR이 작업을 업데이트함",
    taskMoved: "“{{task}}” 작업의 상태를 변경했습니다: {{status}}",
  },
} satisfies LocaleTranslation<typeof notificationJa, "ko">;
