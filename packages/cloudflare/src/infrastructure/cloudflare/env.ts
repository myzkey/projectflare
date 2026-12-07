import type { ProjectFlareQueueMessage } from "../../../../core/src/ports/queue";

export type Env = {
  ASSETS?: Fetcher;
  DB?: D1Database;
  FILES?: R2Bucket;
  PROJECTFLARE_QUEUE?: Queue<ProjectFlareQueueMessage>;
  GITHUB_WEBHOOK_SECRET?: string;
  /** Cloudflare Email Service binding for invitation emails (optional). */
  EMAIL?: { send(message: EmailSendMessage): Promise<{ messageId: string }> };
  /** Sender address on a domain onboarded to Email Service, e.g. invites@example.com. */
  INVITE_FROM_EMAIL?: string;
};

type EmailAddress = string | { email: string; name?: string };

export type EmailSendMessage = {
  to: EmailAddress | EmailAddress[];
  from: EmailAddress;
  subject: string;
  html?: string;
  text?: string;
};
