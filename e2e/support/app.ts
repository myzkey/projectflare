import { expect, type Locator, type Page } from "@playwright/test";
import type { Project } from "./api";

/**
 * Waits until no change made in the page is still on its way to the server. Changes show before the server has them,
 * and while one is being sent the page asks before it is left (beforeunload): a reload or goto then is held up by that
 * dialog. This asks the page the same question with an event of its own, which shows no dialog. Call it before leaving
 * a page where something was changed; with nothing being saved it returns at once.
 */
export async function savesFinished(page: Page) {
  await expect
    .poll(
      () =>
        page.evaluate(() => {
          const event = new Event("beforeunload", { cancelable: true });
          window.dispatchEvent(event);
          return event.defaultPrevented;
        }),
      { message: "a change made in the page is still being saved" },
    )
    .toBe(false);
}

/** The app shell around every page: navigation, the project heading and the toast. English labels. */
export class App {
  constructor(readonly page: Page) {}

  /** Opens a project's overview by its URL and waits for its heading. */
  async openProject(project: Pick<Project, "slug" | "name">, view?: string) {
    await savesFinished(this.page);
    await this.page.goto(`/projects/${project.slug}${view ? `/${view}` : ""}`);
    await expect(this.page.getByRole("heading", { name: project.name })).toBeVisible();
  }

  /** A project's page by path, e.g. `settings?tab=import` or `tasks` (no wait: the page decides what to expect). */
  async gotoProjectPage(project: Pick<Project, "slug">, path: string) {
    await savesFinished(this.page);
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

/** What went wrong while a page was used: console errors, uncaught exceptions and failed API answers. */
export function watchFailures(page: Page) {
  const failures: string[] = [];
  page.on("console", (message) => {
    // The browser logs every answer of 400 or above: a link to something missing gets a 404 by design, and an answer
    // of 500 or above is caught below with its path.
    if (message.type() === "error" && !message.text().startsWith("Failed to load resource")) {
      failures.push(`console: ${message.text()}`);
    }
  });
  page.on("pageerror", (error) => failures.push(`page: ${error.message}`));
  page.on("response", (response) => {
    if (response.url().includes("/api/") && response.status() >= 500) {
      failures.push(`${response.request().method()} ${new URL(response.url()).pathname} → ${response.status()}`);
    }
  });
  return failures;
}
