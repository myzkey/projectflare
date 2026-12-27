import { expect, type Locator, type Page } from "@playwright/test";
import type { Project } from "./api";

/** The app shell around every page: navigation, the project heading and the toast. English labels. */
export class App {
  constructor(readonly page: Page) {}

  /** Opens a project's overview by its URL and waits for its heading. */
  async openProject(project: Pick<Project, "slug" | "name">, view?: string) {
    await this.page.goto(`/projects/${project.slug}${view ? `/${view}` : ""}`);
    await expect(this.page.getByRole("heading", { name: project.name })).toBeVisible();
  }

  /** A project's page by path, e.g. `settings?tab=import` or `tasks` (no wait: the page decides what to expect). */
  async gotoProjectPage(project: Pick<Project, "slug">, path: string) {
    await this.page.goto(`/projects/${project.slug}/${path}`);
  }

  /** A view of the current project in the navigation ("Overview", "Tasks", "Board", "Wiki", "Integrations", …). */
  nav(name: string): Locator {
    return this.page.getByRole("button", { name, exact: true });
  }

  /** The app's toast (the last notice: a success goes by itself after a few seconds, an error stays). */
  get toast(): Locator {
    return this.page.getByRole("status").filter({ has: this.page.getByRole("button", { name: "Dismiss" }) });
  }

  async expectToast(text: string | RegExp) {
    await expect(this.toast.filter({ hasText: text })).toBeVisible();
  }
}
