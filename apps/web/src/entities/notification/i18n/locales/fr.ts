import type { LocaleTranslation } from "@/shared/i18n";
import type { notificationJa } from "../ja";

export default {
  activity: "Mises à jour récentes",
  empty: "Aucune mise à jour pour le moment.",
  event: {
    taskCreated: "Tâche créée",
    taskCreatedBody: "{{task}} a été créée.",
    commentAdded: "Commentaire ajouté à une tâche",
    commentAddedBody: "{{author}} a commenté {{task}}.",
    webhookTaskCreated: "Tâche créée par webhook",
    webhookTaskCreatedBody: "{{task}} a été créée depuis {{source}}.",
    webhookCreatedTask: "Un webhook {{source}} a créé une tâche.",
    githubIssueUpdated: "Issue GitHub mise à jour",
    githubIssueSynced: "Issue GitHub synchronisée",
    githubCommentSynced: "Commentaire GitHub synchronisé",
    githubPullRequestUpdated: "Une PR GitHub a mis à jour la tâche liée",
    taskMoved: "{{task}} déplacée vers {{status}}.",
  },
} satisfies LocaleTranslation<typeof notificationJa, "fr">;
