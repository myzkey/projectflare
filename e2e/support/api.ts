import { randomBytes } from "node:crypto";
import { type APIRequestContext, expect } from "@playwright/test";

/** The organization of the demo data (scripts/seed) and its project that the specs open. */
export const demoWorkspaceId = "ws_demo";
export const seededProject = { id: "prj_launch", slug: "cloudflare-mvp", key: "CNM", name: "Cloudflare Native MVP" };

export type Project = { id: string; slug: string; key: string; name: string };
type Task = { id: string; projectId: string; title: string; status: string; taskKey: string };
type WikiPage = { id: string; projectId: string; title: string; slug: string };
export type ProjectRole = "admin" | "editor" | "viewer";

/** A project key nobody else has: a letter and five letters or digits (the key's longest form). */
function uniqueProjectKey() {
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789";
  return `E${Array.from(randomBytes(5), (byte) => alphabet[byte % alphabet.length]).join("")}`;
}

/**
 * Arranges data through the real REST API as the local development user (local@example.com, the organization
 * owner), so a UI spec only drives the part it tests. Every call fails the test on an unexpected status.
 */
/** Words of form labels other tests find by label (case-insensitive substring match). */
const fieldLabelWords =
  /status|milestone|category|tags|priority|assignee|description|language|attachment|title|parent|due|start/i;

export class Api {
  constructor(private readonly request: APIRequestContext) {}

  private async send<T>(method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE", path: string, data?: unknown): Promise<T> {
    const response = await this.request.fetch(path, { method, data });
    expect(response.ok(), `${method} ${path} → ${response.status()} ${await response.text()}`).toBe(true);
    return (response.status() === 204 ? undefined : await response.json()) as T;
  }

  get<T>(path: string) {
    return this.send<T>("GET", path);
  }

  post<T>(path: string, data: unknown = {}) {
    return this.send<T>("POST", path, data);
  }

  put<T>(path: string, data: unknown) {
    return this.send<T>("PUT", path, data);
  }

  patch<T>(path: string, data: unknown) {
    return this.send<T>("PATCH", path, data);
  }

  delete<T>(path: string) {
    return this.send<T>("DELETE", path);
  }

  /** A new project in the demo organization; you are its admin. */
  createProject(body: { name: string; key?: string; description?: string }) {
    // A project's name shows in the sidebar ("Show the pages of <name>"), so a field label inside it would make
    // another test's getByLabel("Status") match the sidebar button as well: keep those words out of names.
    if (fieldLabelWords.test(body.name)) throw new Error(`Project name "${body.name}" contains a form label word`);
    return this.post<Project>(`/api/workspaces/${demoWorkspaceId}/projects`, { key: uniqueProjectKey(), ...body });
  }

  /** `body` takes what POST /api/projects/:id/tasks takes (status, priority, dueOn, parentTaskId, tags, …). */
  createTask(projectId: string, body: { title: string } & Record<string, unknown>) {
    return this.post<Task>(`/api/projects/${projectId}/tasks`, body);
  }

  updateTask(taskId: string, body: Record<string, unknown>) {
    return this.patch<Task>(`/api/tasks/${taskId}`, body);
  }

  createWikiPage(
    projectId: string,
    body: { title: string; slug: string; bodyMarkdown?: string; parentPageId?: string | null },
  ) {
    return this.post<WikiPage>(`/api/projects/${projectId}/wiki`, body);
  }

  /** Adds a person of the demo organization (by email, see docs/development.md) to a project. */
  async addMember(projectId: string, email: string, role: ProjectRole = "editor") {
    const members = await this.get<{ userId: string; email: string }[]>(`/api/workspaces/${demoWorkspaceId}/members`);
    const member = members.find((candidate) => candidate.email === email);
    if (!member) throw new Error(`No member ${email} in ${demoWorkspaceId}`);
    await this.post(`/api/projects/${projectId}/members`, { userId: member.userId, role });
    return member;
  }
}
