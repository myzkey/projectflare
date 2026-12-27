import { parseCommentBody } from "./task-collaboration";
import { type Brand, type HttpUrl, invalid, parseHttpUrl, parseName, type Text } from "./values";

export type GitHubRepository = {
  id: string;
  github_integration_id: string;
  project_id: string | null;
  owner: string;
  name: string;
  repository_url: string;
  created_at: string;
  updated_at: string;
};

export type GitHubWebhookPayload = {
  action?: string;
  repository?: {
    full_name?: string;
    html_url?: string;
    owner?: { login?: string };
    name?: string;
  };
  issue?: {
    number?: number;
    title?: string;
    body?: string | null;
    html_url?: string;
    state?: string;
    /** When the issue last changed: an event older than the last one applied is skipped. */
    updated_at?: string;
  };
  comment?: {
    id?: number;
    body?: string;
    html_url?: string;
    user?: { login?: string };
  };
  pull_request?: {
    title?: string;
    body?: string | null;
    html_url?: string;
    state?: string;
    merged?: boolean;
    /** A draft is not ready for review yet. */
    draft?: boolean;
    /** The author's relation to the repository: OWNER, MEMBER, COLLABORATOR, CONTRIBUTOR, NONE, … */
    author_association?: string;
    updated_at?: string;
  };
  sender?: { login?: string };
};

export function repositoryFullNameFromPayload(payload: GitHubWebhookPayload): string | null {
  const owner = payload.repository?.owner?.login;
  const name = payload.repository?.name;
  return owner && name ? `${owner}/${name}` : null;
}

/** What a reader of the rendered text does not see as text: HTML comments, fenced code blocks and inline code. */
function visibleMarkdown(text: string): string {
  const lines: string[] = [];
  let fence: string | null = null;
  for (const line of text.replace(/<!--[\s\S]*?(?:-->|$)/g, " ").split(/\r?\n/)) {
    const marker = /^ {0,3}(`{3,}|~{3,})/.exec(line)?.[1];
    if (fence) {
      // A fence closes with a run of the same character, at least as long, and nothing after it.
      if (
        marker &&
        marker[0] === fence[0] &&
        marker.length >= fence.length &&
        !line.trim().slice(marker.length).trim()
      ) {
        fence = null;
      }
      continue;
    }
    if (marker) {
      fence = marker;
      continue;
    }
    lines.push(line);
  }
  return lines.join("\n").replace(/(`+)[\s\S]*?\1/g, " ");
}

/**
 * The issues of the repository that a pull request's text closes, as GitHub reads it: a closing keyword (close,
 * closes, closed, fix, fixes, fixed, resolve, resolves, resolved, an optional colon) and then `#12`,
 * `owner/repo#12` or the issue's URL. Issues of other repositories, references without a keyword, and text in HTML
 * comments or code are left out. The URLs are written with the repository's own name, as GitHub links the issues.
 */
export function closingIssueUrls(text: string, repositoryFullName: string): string[] {
  const repository = repositoryFullName.toLowerCase();
  const pattern =
    /\b(?:close[sd]?|fix(?:e[sd])?|resolve[sd]?):?[ \t]+(?:https:\/\/github\.com\/([\w.-]+\/[\w.-]+)\/issues\/(\d+)|(?:([\w.-]+\/[\w.-]+))?#(\d+))(?![\w/-])/gi;
  const urls = new Set<string>();
  for (const match of visibleMarkdown(text).matchAll(pattern)) {
    const named = match[1] ?? match[3];
    if (named && named.toLowerCase() !== repository) continue;
    urls.add(`https://github.com/${repositoryFullName}/issues/${Number(match[2] ?? match[4])}`);
  }
  return [...urls];
}

/**
 * A comment synced from GitHub, as kept here: its author's login before the text, so it reads as theirs. The text
 * follows the rules of any comment (`parseCommentBody`: trimmed, not blank, 100,000 characters with the prefix);
 * 400 otherwise.
 */
export function gitHubCommentBody(author: string, body: unknown): Text {
  return parseCommentBody(`[GitHub:${author}] ${parseCommentBody(body)}`);
}

/** How long a claim on an issue without a task holds before another worker may make the issue's task. */
export const gitHubIssueClaimMs = 5 * 60 * 1000;

/** A GitHub account (user or organization) name, as GitHub allows it. */
export type GitHubOwner = Brand<string, "Text" | "Name" | "GitHubOwner">;
/** A GitHub repository name, as GitHub allows it. */
export type GitHubRepositoryName = Brand<string, "Text" | "Name" | "GitHubRepositoryName">;

/** GitHub's own limits on names: 39 characters for an account, 100 for a repository. */
export const gitHubNameLimits = { owner: 39, repository: 100 } as const;

/** A repository a request names: owner and name as GitHub allows them, and its URL derived from them. */
export type GitHubRepositoryRef = { owner: GitHubOwner; name: GitHubRepositoryName; url: HttpUrl };

/**
 * The repository a request names. The owner is letters, digits, hyphens (and the underscore of managed accounts),
 * not starting or ending with a hyphen, at most 39 characters; the name letters, digits, `.`, `_` and `-`, at most
 * 100, not `.` or `..`. Blank is `github_owner_and_name_required`, anything else `invalid_github_repository`. The URL
 * is always `https://github.com/owner/name`; one that is sent must name that same repository (case aside, with or
 * without a trailing `/` or `.git`).
 */
export function parseGitHubRepositoryRef(input: { owner: unknown; name: unknown; url?: unknown }): GitHubRepositoryRef {
  const wrong = "invalid_github_repository";
  const codes = { type: wrong, invalid: wrong, tooLong: wrong, required: "github_owner_and_name_required" };
  const blank = (value: unknown) =>
    value === undefined || value === null || (typeof value === "string" && !value.trim());
  if (blank(input.owner)) invalid(codes.required, "owner");
  if (blank(input.name)) invalid(codes.required, "name");
  const owner = parseName(input.owner, { field: "owner", max: gitHubNameLimits.owner, codes });
  const name = parseName(input.name, { field: "name", max: gitHubNameLimits.repository, codes });
  if (!/^[A-Za-z0-9_](?:[A-Za-z0-9_-]*[A-Za-z0-9_])?$/.test(owner)) invalid(codes.type, "owner");
  if (!/^[A-Za-z0-9._-]+$/.test(name) || name === "." || name === "..") invalid(codes.type, "name");
  const url = `https://github.com/${owner}/${name}` as HttpUrl;
  if (!blank(input.url)) {
    const sent = parseHttpUrl(input.url, { field: "repositoryUrl", codes });
    const normalized = sent
      .replace(/\/+$/, "")
      .replace(/\.git$/i, "")
      .replace(/^https:\/\/www\./i, "https://");
    if (normalized.toLowerCase() !== url.toLowerCase()) invalid(codes.type, "repositoryUrl");
  }
  return { owner: owner as GitHubOwner, name: name as GitHubRepositoryName, url };
}

/** What a GitHub delivery's headers and action may be once its signature is checked (docs/limits.md). */
export const gitHubDeliveryLimits = { event: 100, deliveryId: 100, action: 100 } as const;

/**
 * A signed GitHub delivery's event name (X-GitHub-Event, `unknown` when missing), delivery id (X-GitHub-Delivery,
 * optional) and payload action: each what GitHub sends (letters, digits, `_`, `-`, `.`), at most 100 characters.
 * Anything else is 400 `invalid_github_delivery` with the field: they are stored with the event.
 */
export function parseGitHubDelivery(input: { event: unknown; deliveryId: unknown; action: unknown }): {
  event: string;
  deliveryId: string | null;
  action: string | null;
} {
  const token = (value: unknown, field: string, max: number) => {
    if (typeof value !== "string" || value.length > max || !/^[A-Za-z0-9_.-]+$/.test(value)) {
      invalid("invalid_github_delivery", field);
    }
    return value;
  };
  const absent = (value: unknown) => value === undefined || value === null || value === "";
  return {
    event: absent(input.event) ? "unknown" : token(input.event, "X-GitHub-Event", gitHubDeliveryLimits.event),
    deliveryId: absent(input.deliveryId)
      ? null
      : token(input.deliveryId, "X-GitHub-Delivery", gitHubDeliveryLimits.deliveryId),
    action: absent(input.action) ? null : token(input.action, "action", gitHubDeliveryLimits.action),
  };
}

/** A synced GitHub comment's author: the login as GitHub gives it, else `github`. */
export function gitHubCommentAuthor(login: unknown): string {
  return typeof login === "string" && /^[A-Za-z0-9_](?:[A-Za-z0-9_-]{0,38})(?:\[bot\])?$/.test(login)
    ? login
    : "github";
}
