import type { LocaleTranslation } from "@/shared/i18n";
import type { notificationJa } from "../ja";

export default {
  activity: "Ostatnie zmiany",
  empty: "Brak zmian.",
  event: {
    taskCreated: "Utworzono zadanie",
    taskCreatedBody: "Utworzono „{{task}}”.",
    commentAdded: "Dodano komentarz do zadania",
    commentAddedBody: "Skomentowano „{{task}}” · {{author}}.",
    webhookTaskCreated: "Utworzono zadanie z Webhook",
    webhookTaskCreatedBody: "Utworzono „{{task}}” z {{source}}.",
    webhookCreatedTask: "Webhook {{source}} utworzył zadanie.",
    githubIssueUpdated: "Zaktualizowano zgłoszenie GitHub",
    githubIssueSynced: "Zsynchronizowano zgłoszenie GitHub",
    githubCommentSynced: "Zsynchronizowano komentarz GitHub",
    githubPullRequestUpdated: "PR w GitHub zaktualizował powiązane zadanie",
    taskMoved: "Przeniesiono „{{task}}” do: {{status}}.",
  },
} satisfies LocaleTranslation<typeof notificationJa, "pl">;
