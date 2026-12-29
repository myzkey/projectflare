import { type CalendarDate, type HttpUrl, type Name, parseName } from "./values";
import { ApplicationError } from "./errors";

/**
 * An organization as the domain sees it: camelCase fields, independent of how a database stores it (the
 * repositories' workspace-mapper) or how HTTP shows it (presentation/workspace-presenter.ts gives today's JSON).
 * The fields marked "read with the organization" are filled when a repository reads it; one made by
 * `createWorkspaceUseCase` and not yet read back leaves them out (undefined).
 */
export type Workspace = {
  id: string;
  name: string;
  createdAt: string;
  updatedAt: string;
  /** Read with the organization: when its first-run setup was finished (null: not yet). */
  onboardedAt?: string | null;
  /** Read with the organization: when its getting-started checklist was dismissed (null: not yet). */
  checklistDismissedAt?: string | null;
};

/**
 * How many organizations one person may own (docs/limits.md): once they are owner of that many, however they
 * became it, creating another is refused. Joining or being made owner of one that exists is never refused.
 */
export const maxOwnedWorkspaces = 50;

export const workspaceLimitReached = () =>
  new ApplicationError("workspace_limit_reached", 409, { limit: "ownedWorkspaces", max: maxOwnedWorkspaces });

/**
 * A project as the domain sees it: camelCase fields, dates as CalendarDate and its repository link as an HttpUrl,
 * independent of how a database stores it (the repositories' mapper turns rows into projects) or how HTTP and MCP
 * show it (a presenter gives today's JSON).
 *
 * The fields marked "read with the project" are filled when a repository reads it; a project made by
 * `createProjectUseCase` and not yet read back leaves them out (undefined).
 */
export type Project = {
  id: string;
  workspaceId: string;
  /** Read with the project: its organization's name. */
  workspaceName?: string;
  name: string;
  /** The project's name in URLs (/projects/:slug), unique in its organization. */
  slug: string;
  /** Short and uppercase (PF): the start of its tasks' keys (PF-142), unique in its organization. */
  key?: string | null;
  /** One emoji that marks the project, or null: then its colour alone marks it. Read with the project. */
  icon?: string | null;
  /** One of projectColorNames, or null: then its colour follows from its id. Read with the project. */
  color?: string | null;
  description: string | null;
  status: string;
  startsOn: CalendarDate | null;
  dueOn: CalendarDate | null;
  githubRepositoryUrl: HttpUrl | null;
  createdAt: string;
  updatedAt: string;
  /** Read with the project: the highest number given to one of its tasks so far (the next task gets the one after). */
  lastTaskNumber?: number;
  /** Read with the project: raised by every change of its task tree (a parent given or taken), see the task ports. */
  taskTreeVersion?: number;
};

/** The longest project name, in characters. */
export const projectNameMaxLength = 200;

/** The longest project slug, in characters. */
export const projectSlugMaxLength = 50;

/**
 * Lowercase letters, digits and inner hyphens, at most `projectSlugMaxLength`; "new" is the new-project page. As a
 * pattern's source without anchors, written so an HTML `pattern` attribute (which compiles with the `v` flag) takes
 * it as it is.
 */
export const projectSlugPatternSource = String.raw`[a-z0-9](?:[a-z0-9\-]{0,${projectSlugMaxLength - 2}}[a-z0-9])?`;
const projectSlugPattern = new RegExp(`^${projectSlugPatternSource}$`);
const reservedProjectSlugs = new Set(["new"]);

export function isProjectSlug(value: string): boolean {
  return projectSlugPattern.test(value) && !reservedProjectSlugs.has(value);
}

/** A slug from a name, or "" when the name has no Latin letters or digits. */
export function suggestProjectSlug(name: string): string {
  return name
    .normalize("NFKD")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, projectSlugMaxLength)
    .replace(/-+$/, "");
}

/** The longest project key, in characters. */
export const projectKeyMaxLength = 6;

/** 2 to 6 uppercase letters or digits, starting with a letter (PF, WEB2). */
const projectKeyPattern = new RegExp(`^[A-Z][A-Z0-9]{1,${projectKeyMaxLength - 1}}$`);

export function isProjectKey(value: string): boolean {
  return projectKeyPattern.test(value);
}

/** A key typed by someone, as stored: trimmed and uppercase. */
export function normalizeProjectKey(value: string): string {
  return value.trim().toUpperCase();
}

/**
 * A key from a project's slug or name: the initials of its words when it has two or more (website-redesign → WR),
 * else its first three letters (mobile → MOB); "PRJ" when it has fewer than two Latin letters.
 */
export function suggestProjectKey(slugOrName: string): string {
  const words = slugOrName
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .toUpperCase()
    .split(/[^A-Z0-9]+/)
    .map((word) => word.replace(/^[0-9]+/, ""))
    .filter(Boolean);
  const initials = words
    .map((word) => word[0])
    .join("")
    .slice(0, 4);
  const key = words.length >= 2 ? initials : (words[0] ?? "").replace(/[0-9]/g, "").slice(0, 3);
  return isProjectKey(key) ? key : "PRJ";
}

/** The colours a project can be given: the design's six project colours. */
export const projectColorNames = ["blue", "teal", "violet", "amber", "rose", "green"] as const;
export type ProjectColorName = (typeof projectColorNames)[number];

export function isProjectColor(value: string): value is ProjectColorName {
  return (projectColorNames as readonly string[]).includes(value);
}

/** The longest project icon, in UTF-16 code units: room for one emoji built of several (a family, a flag). */
export const projectIconMaxLength = 32;

/** A project's icon: exactly one emoji (a flag, a person with a skin tone or a family counts as one). */
export function isProjectIcon(value: string): boolean {
  if (!value || value.length > projectIconMaxLength) return false;
  const graphemes = [...new Intl.Segmenter(undefined, { granularity: "grapheme" }).segment(value)];
  return graphemes.length === 1 && /\p{Extended_Pictographic}|\p{Regional_Indicator}/u.test(value);
}

/** The task's key (PF-142), or null while its project has no key or it has no number. */
export function taskKeyOf(projectKey: string | null | undefined, number: number | null | undefined): string | null {
  return projectKey && number ? `${projectKey}-${number}` : null;
}

/** Splits a task key (PF-142, pf-142) into its project key and number, or null when it is not one. */
export function parseTaskKey(value: string): { key: string; number: number } | null {
  const match = /^([A-Za-z][A-Za-z0-9]{1,5})-([1-9][0-9]{0,8})$/.exec(value.trim());
  return match ? { key: (match[1] as string).toUpperCase(), number: Number(match[2]) } : null;
}

/** The longest organization name, in characters: the same when it is made and when it is renamed. */
export const workspaceNameMaxLength = 200;

/** An organization's name as sent: a Name of at most 200 characters; blank (or left out) is null. */
export function workspaceNameOf(value: unknown): Name | null {
  if (value === undefined || value === null || (typeof value === "string" && !value.trim())) return null;
  return parseName(value, { field: "name", max: workspaceNameMaxLength });
}
