import type { LocaleTranslation } from "@/shared/i18n";
import type { notificationJa } from "../ja";

export default {
  activity: "Atualizações recentes",
  empty: "Nenhuma atualização ainda.",
  event: {
    taskCreated: "Tarefa criada",
    taskCreatedBody: "{{task}} foi criada.",
    commentAdded: "Comentário adicionado à tarefa",
    commentAddedBody: "{{author}} comentou em {{task}}.",
    webhookTaskCreated: "Tarefa criada por webhook",
    webhookTaskCreatedBody: "{{task}} foi criada a partir de {{source}}.",
    webhookCreatedTask: "Um webhook de {{source}} criou uma tarefa.",
    githubIssueUpdated: "Issue do GitHub atualizada",
    githubIssueSynced: "Issue do GitHub sincronizada",
    githubCommentSynced: "Comentário do GitHub sincronizado",
    githubPullRequestUpdated: "PR do GitHub atualizou a tarefa vinculada",
    taskMoved: "{{task}} foi movida para {{status}}.",
  },
} satisfies LocaleTranslation<typeof notificationJa, "pt-BR">;
