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

/** A comment synced from GitHub, as kept here: its author's login before the text, so it reads as theirs. */
export function gitHubCommentBody(author: string, body: string): string {
  return `[GitHub:${author}] ${body}`;
}

/** How long a claim on an issue without a task holds before another worker may make the issue's task. */
export const gitHubIssueClaimMs = 5 * 60 * 1000;
