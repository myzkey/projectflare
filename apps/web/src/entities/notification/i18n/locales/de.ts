import type { LocaleTranslation } from "@/shared/i18n";
import type { notificationJa } from "../ja";

export default {
  activity: "Letzte Aktualisierungen",
  empty: "Noch keine Aktualisierungen.",
  event: {
    taskCreated: "Aufgabe erstellt",
    taskCreatedBody: "{{task}} wurde erstellt.",
    commentAdded: "Kommentar zu Aufgabe hinzugefügt",
    commentAddedBody: "{{author}} hat {{task}} kommentiert.",
    webhookTaskCreated: "Aufgabe per Webhook erstellt",
    webhookTaskCreatedBody: "{{task}} wurde aus {{source}} erstellt.",
    webhookCreatedTask: "Ein {{source}}-Webhook hat eine Aufgabe erstellt.",
    githubIssueUpdated: "GitHub-Issue aktualisiert",
    githubIssueSynced: "GitHub-Issue synchronisiert",
    githubCommentSynced: "GitHub-Kommentar synchronisiert",
    githubPullRequestUpdated: "GitHub-PR hat verknüpfte Aufgabe aktualisiert",
    taskMoved: "{{task}} wurde nach {{status}} verschoben.",
  },
} satisfies LocaleTranslation<typeof notificationJa, "de">;
