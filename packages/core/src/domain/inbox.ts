/**
 * A person's inbox: what others did that concerns them.
 *
 * - assigned:  someone else assigned a task to them (on creation or later).
 * - commented: someone else commented on a task assigned to them.
 * - mentioned: someone else mentioned them in a comment (see findMentions).
 *
 * Nobody is notified of their own actions, and only people who can see the task's project are notified.
 * One comment notifies a person once: a mention of the assignee is a mention.
 */
export const inboxNotificationKinds = ["assigned", "commented", "mentioned"] as const;
export type InboxNotificationKind = (typeof inboxNotificationKinds)[number];

export type InboxNotification = {
  id: string;
  workspaceId: string;
  /** The person notified. */
  userId: string;
  kind: InboxNotificationKind;
  projectId: string;
  taskId: string;
  commentId: string | null;
  /** Who did it; null for an automation. */
  actorUserId: string | null;
  /** The start of the comment, for "commented" and "mentioned". */
  excerpt: string | null;
  readAt: string | null;
  createdAt: string;
  // Filled in when listed.
  actorName?: string | null;
  taskTitle?: string | null;
  taskKey?: string | null;
  projectName?: string | null;
  projectSlug?: string | null;
};

/** Someone who can be mentioned: a person who can see the project. */
export type MentionCandidate = { userId: string; name: string | null; email: string };

/** What may not come right before a mention's "@": the end of an email's local part ("a@b.com" is no mention). */
const beforeMention = /[A-Za-z0-9_.+-]/;

/** The names a person is mentioned by: their name as shown in the app, and the part of their email before the "@". */
function mentionHandles(person: MentionCandidate): string[] {
  return [person.name?.trim(), person.email.split("@")[0]].filter((handle): handle is string => Boolean(handle));
}

/**
 * The text that mentions a person, as findMentions reads it: "@" and their name ("@Mia Chen"), or the part of their
 * email before the "@" when they have no name. Followed by a space or punctuation when written into a text.
 */
export function mentionText(person: MentionCandidate): string {
  return `@${mentionHandles(person)[0] ?? ""}`;
}

/**
 * A mention being written at the end of `text` (the text before the caret), where findMentions takes one: "@" and
 * what follows it up to the caret (`query`: no white space or "@", at most 50 characters). For suggestions while
 * writing a comment.
 */
export function typedMention(text: string): { index: number; query: string } | null {
  const match = /@([^\s@]{0,50})$/.exec(text);
  if (!match) return null;
  if (match.index > 0 && beforeMention.test(text[match.index - 1] as string)) return null;
  return { index: match.index, query: match[1] ?? "" };
}

/**
 * The people a text mentions, in the order first mentioned.
 *
 * Syntax: "@" followed by a person's name as shown in the app ("@佐藤 美咲", "@Mia Chen") or the part of their
 * email before the "@" ("@mia"), ignoring case. The "@" does not follow a Latin letter, digit or one of "_.+-"
 * (so "a@b.com" is no mention; "確認@佐藤" is one), and the name is not followed by a Latin letter, digit or "_" ("@Mia" does not
 * mention "Mi"). When several names fit, the longest wins ("@Mia Chen" over "@Mia").
 */
export function findMentions(text: string, people: readonly MentionCandidate[]): string[] {
  const handles = people
    .flatMap((person) =>
      mentionHandles(person).map((handle) => ({ handle: handle.toLowerCase(), userId: person.userId })),
    )
    .sort((a, b) => b.handle.length - a.handle.length);
  const lower = text.toLowerCase();
  const found: string[] = [];
  for (let at = lower.indexOf("@"); at !== -1; at = lower.indexOf("@", at + 1)) {
    if (at > 0 && beforeMention.test(lower[at - 1] as string)) continue;
    const rest = lower.slice(at + 1);
    const match = handles.find(
      ({ handle }) => rest.startsWith(handle) && !/^[A-Za-z0-9_]/.test(rest.slice(handle.length)),
    );
    if (match && !found.includes(match.userId)) found.push(match.userId);
  }
  return found;
}

const excerptLength = 140;

/** A comment shortened for the inbox: one line, at most 140 characters. */
export function commentExcerpt(body: string): string {
  const line = body.replace(/\s+/g, " ").trim();
  const chars = [...line];
  return chars.length > excerptLength ? `${chars.slice(0, excerptLength - 1).join("")}…` : line;
}

/**
 * Who a new comment notifies, and how: the people it mentions, then the task's assignee (when not mentioned).
 * Never the author, and only people in `audience` (those who can see the project).
 */
export function commentRecipients(input: {
  body: string;
  authorUserId: string | null;
  assigneeUserId: string | null;
  audience: readonly MentionCandidate[];
}): { userId: string; kind: "mentioned" | "commented" }[] {
  const canSee = new Set(input.audience.map((person) => person.userId));
  const recipients: { userId: string; kind: "mentioned" | "commented" }[] = findMentions(
    input.body,
    input.audience,
  ).map((userId) => ({ userId, kind: "mentioned" }));
  if (input.assigneeUserId && !recipients.some((recipient) => recipient.userId === input.assigneeUserId)) {
    recipients.push({ userId: input.assigneeUserId, kind: "commented" });
  }
  return recipients.filter((recipient) => recipient.userId !== input.authorUserId && canSee.has(recipient.userId));
}
