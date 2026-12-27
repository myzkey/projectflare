import type { LocaleTranslation } from "@/shared/i18n";
import type { notificationJa } from "../ja";

export default {
  activity: "Siste oppdateringer",
  empty: "Ingen oppdateringer ennå.",
  event: {
    taskCreated: "Oppgave opprettet",
    taskCreatedBody: "{{task}} ble opprettet.",
    commentAdded: "Kommentar lagt til på oppgave",
    commentAddedBody: "{{author}} kommenterte {{task}}.",
    webhookTaskCreated: "Oppgave opprettet via webhook",
    webhookTaskCreatedBody: "{{task}} ble opprettet fra {{source}}.",
    webhookCreatedTask: "En webhook fra {{source}} opprettet en oppgave.",
    githubIssueUpdated: "GitHub-sak oppdatert",
    githubIssueSynced: "GitHub-sak synkronisert",
    githubCommentSynced: "GitHub-kommentar synkronisert",
    githubPullRequestUpdated: "GitHub-PR oppdaterte koblet oppgave",
    taskMoved: "{{task}} ble flyttet til {{status}}.",
  },
} satisfies LocaleTranslation<typeof notificationJa, "nb">;
