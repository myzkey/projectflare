import type { LocaleTranslation } from "@/shared/i18n";
import type { notificationJa } from "../ja";

export default {
  activity: "Actualizaciones recientes",
  empty: "Aún no hay actualizaciones.",
  event: {
    taskCreated: "Tarea creada",
    taskCreatedBody: "Se ha creado {{task}}.",
    commentAdded: "Comentario añadido a una tarea",
    commentAddedBody: "{{author}} comentó en {{task}}.",
    webhookTaskCreated: "Tarea creada por webhook",
    webhookTaskCreatedBody: "Se ha creado {{task}} desde {{source}}.",
    webhookCreatedTask: "Un webhook de {{source}} creó una tarea.",
    githubIssueUpdated: "Issue de GitHub actualizado",
    githubIssueSynced: "Issue de GitHub sincronizado",
    githubCommentSynced: "Comentario de GitHub sincronizado",
    githubPullRequestUpdated: "Un PR de GitHub actualizó la tarea vinculada",
    taskMoved: "{{task}} pasó a {{status}}.",
  },
} satisfies LocaleTranslation<typeof notificationJa, "es-ES">;
