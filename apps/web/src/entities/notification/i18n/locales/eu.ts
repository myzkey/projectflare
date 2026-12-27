import type { LocaleTranslation } from "@/shared/i18n";
import type { notificationJa } from "../ja";

export default {
  activity: "Azken eguneratzeak",
  empty: "Ez dago eguneratzerik oraindik.",
  event: {
    taskCreated: "Zeregina sortu da",
    taskCreatedBody: "Sortu da: {{task}}.",
    commentAdded: "Iruzkina gehitu zaio zereginari",
    commentAddedBody: "Iruzkina {{task}} zereginean · {{author}}.",
    webhookTaskCreated: "Zeregina sortu da webhook bidez",
    webhookTaskCreatedBody: "{{task}} sortu da ({{source}}).",
    webhookCreatedTask: "{{source}} webhook batek zeregin bat sortu du.",
    githubIssueUpdated: "GitHub issue-a eguneratu da",
    githubIssueSynced: "GitHub issue-a sinkronizatu da",
    githubCommentSynced: "GitHub iruzkina sinkronizatu da",
    githubPullRequestUpdated: "GitHub PR batek lotutako zeregina eguneratu du",
    taskMoved: "{{task}} → {{status}}.",
  },
} satisfies LocaleTranslation<typeof notificationJa, "eu">;
