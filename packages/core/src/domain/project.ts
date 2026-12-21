export type Workspace = {
  id: string;
  name: string;
  created_at: string;
  updated_at: string;
};

export type Project = {
  id: string;
  workspace_id: string;
  workspace_name?: string;
  name: string;
  /** The project's name in URLs (/projects/:slug), unique in its organization. */
  slug: string;
  description: string | null;
  status: string;
  starts_on: string | null;
  due_on: string | null;
  github_repository_url: string | null;
  created_at: string;
  updated_at: string;
};

/** Lowercase letters, digits and inner hyphens; "new" is the new-project page. */
const projectSlugPattern = /^[a-z0-9](?:[a-z0-9-]{0,48}[a-z0-9])?$/;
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
    .slice(0, 50)
    .replace(/-+$/, "");
}
