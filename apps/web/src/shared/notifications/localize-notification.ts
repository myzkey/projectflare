import { dictionaries, type Messages, type Notification } from "@projectflare/admin";

const english = dictionaries.en;

/** English status label (as the server writes it) → localized label. */
function localizeStatus(label: string, messages: Messages) {
  const entry = Object.entries(english.status).find(([, value]) => value === label);
  return entry ? ((messages.status as Record<string, string>)[entry[0]] ?? label) : label;
}

type Rule = {
  title: string;
  localizeTitle(messages: Messages): string;
  /** Rewrites the body when it has the shape the server writes; other bodies are kept as they are. */
  body?: Array<{ pattern: RegExp; localize(match: RegExpMatchArray, messages: Messages): string }>;
};

// The server stores notification text in English. These rules recognise its templates so that
// both new and already stored notifications appear in the reader's language.
const rules: Rule[] = [
  {
    title: "Task created",
    localizeTitle: (m) => m.events.taskCreated,
    body: [{ pattern: /^(.+) was created\.$/s, localize: ([, task], m) => m.events.taskCreatedBody(task) }],
  },
  {
    title: "Task comment added",
    localizeTitle: (m) => m.events.commentAdded,
    body: [
      {
        pattern: /^(.+) commented on (.+)\.$/s,
        localize: ([, author, task], m) => m.events.commentAddedBody(author, task),
      },
    ],
  },
  {
    title: "Webhook task created",
    localizeTitle: (m) => m.events.webhookTaskCreated,
    body: [
      {
        pattern: /^(.+) was created from (.+)\.$/s,
        localize: ([, task, source], m) => m.events.webhookTaskCreatedBody(task, source),
      },
      {
        pattern: /^A (.+) webhook created a task\.$/s,
        localize: ([, source], m) => m.events.webhookCreatedTask(source),
      },
    ],
  },
  { title: "GitHub issue updated", localizeTitle: (m) => m.events.githubIssueUpdated },
  { title: "GitHub issue synced", localizeTitle: (m) => m.events.githubIssueSynced },
  {
    title: "GitHub comment synced",
    localizeTitle: (m) => m.events.githubCommentSynced,
    body: [
      {
        pattern: /^(.+) commented on (.+)\.$/s,
        localize: ([, author, task], m) => m.events.commentAddedBody(author, task),
      },
    ],
  },
  {
    title: "GitHub PR updated linked task",
    localizeTitle: (m) => m.events.githubPullRequestUpdated,
    body: [
      {
        pattern: /^(.+) moved to (.+)\.$/s,
        localize: ([, task, status], m) => m.events.taskMoved(task, localizeStatus(status, m)),
      },
    ],
  },
];

export function localizeNotification(notification: Notification, messages: Messages) {
  const rule = rules.find((candidate) => candidate.title === notification.title);
  if (!rule) return { title: notification.title, body: notification.body };
  const bodyRule = rule.body
    ?.map((candidate) => ({ candidate, match: notification.body.match(candidate.pattern) }))
    .find((entry) => entry.match);
  return {
    title: rule.localizeTitle(messages),
    body: bodyRule?.match ? bodyRule.candidate.localize(bodyRule.match, messages) : notification.body,
  };
}
