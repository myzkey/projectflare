// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { App } from "@/app/app";
import { notify } from "@/shared/lib";
import { preloadApp, resetApp, stubAppApi, responses, setOverrides, switchProject } from "./support/app";

beforeAll(preloadApp, 60_000);

describe("React app: project, personal and organization settings", () => {
  beforeEach(() => stubAppApi());
  afterEach(resetApp);

  it("opens the project settings from the overview, where an admin edits the project", async () => {
    // Updates echo the patch back (see the fetch stub).
    const patches = () =>
      vi
        .mocked(fetch)
        .mock.calls.filter(([url, init]) => init?.method === "PATCH" && String(url).endsWith("/api/projects/prj_1"))
        .map(([, init]) => JSON.parse(String(init?.body)));
    render(<App />);

    const about = await screen.findByRole("region", { name: "About this project" });
    expect(within(about).getByText("A real project dashboard")).toBeTruthy();
    fireEvent.click(within(about).getByRole("button", { name: "Project settings" }));
    // Its own page, under the project, on its first tab.
    expect(window.location.pathname).toBe("/projects/mvp/settings");
    const form = await screen.findByRole("form", { name: "Project settings" });
    expect(screen.getByRole("button", { name: "General" }).getAttribute("aria-current")).toBe("true");
    const trail = screen.getByRole("navigation", { name: "You are here" });
    expect(within(trail).getByText("Project settings").getAttribute("aria-current")).toBe("page");
    expect(within(trail).getByRole("button", { name: "Overview" })).toBeTruthy();
    expect((within(form).getByRole("textbox", { name: "Description" }) as HTMLTextAreaElement).value).toBe(
      "A real project dashboard",
    );
    fireEvent.change(within(form).getByRole("textbox", { name: "Description" }), {
      target: { value: "Offline and push" },
    });
    // An end before the start cannot be saved.
    fireEvent.change(within(form).getByLabelText("End date"), { target: { value: "2026-05-01" } });
    expect(within(form).getByRole("button", { name: "Save" })).toHaveProperty("disabled", true);
    fireEvent.change(within(form).getByLabelText("End date"), { target: { value: "" } });
    // An icon and a colour: none yet, then an emoji of the list and a colour.
    const icons = within(form).getByRole("group", { name: "Icon" });
    expect(within(icons).getByRole("radio", { name: "None" })).toHaveProperty("checked", true);
    fireEvent.click(within(icons).getByRole("radio", { name: "🚀" }));
    fireEvent.click(within(within(form).getByRole("group", { name: "Color" })).getByRole("radio", { name: "Violet" }));
    fireEvent.click(within(form).getByRole("button", { name: "Save" }));
    await waitFor(() =>
      expect(patches()).toEqual([
        {
          name: "Cloudflare Native MVP",
          icon: "🚀",
          color: "violet",
          description: "Offline and push",
          startsOn: "2026-06-01",
          dueOn: null,
        },
      ]),
    );
    // A project without a key yet sends none (it gets one when saved). Saved: back to the overview.
    await waitFor(() => expect(window.location.pathname).toBe("/projects/mvp"));
  });

  it("changes the project's key, warning that every task's ID changes, and says when it is taken", async () => {
    const projects = responses["/api/workspaces/ws_demo/projects"] as Array<Record<string, unknown>>;
    setOverrides({ "/api/workspaces/ws_demo/projects": projects.map((project) => ({ ...project, key: "CNM" })) });
    const patch = vi.mocked(fetch).getMockImplementation();
    vi.mocked(fetch).mockImplementation(async (input, init) =>
      init?.method === "PATCH" && String(input).endsWith("/api/projects/prj_1")
        ? new Response(JSON.stringify({ error: "project_key_taken" }), { status: 409 })
        : (patch?.(input, init) as Promise<Response>),
    );
    window.history.replaceState(null, "", "/projects/mvp/settings");
    render(<App />);

    const form = await screen.findByRole("form", { name: "Project settings" });
    const key = within(form).getByRole("textbox", { name: "Key" }) as HTMLInputElement;
    expect(key.value).toBe("CNM");
    expect(within(form).getByText(/start of its tasks' IDs \(CNM-1\)/)).toBeTruthy();
    fireEvent.change(key, { target: { value: "c" } });
    expect(within(form).getByText("Use 2–6 letters or digits, starting with a letter.")).toBeTruthy();
    expect(within(form).getByRole("button", { name: "Save" })).toHaveProperty("disabled", true);
    fireEvent.change(key, { target: { value: "web" } });
    expect(key.value).toBe("WEB");
    expect(within(form).getByText(/changes the ID of every task in this project, to WEB-1/)).toBeTruthy();
    fireEvent.click(within(form).getByRole("button", { name: "Save" }));
    expect(await within(form).findByText("Another project uses this key.")).toBeTruthy();
    expect(window.location.pathname).toBe("/projects/mvp/settings");
  });

  it("goes back to the overview from the settings' breadcrumbs", async () => {
    window.history.replaceState(null, "", "/projects/mvp/settings");
    render(<App />);

    const trail = await screen.findByRole("navigation", { name: "You are here" });
    fireEvent.click(within(trail).getByRole("button", { name: "Overview" }));
    expect(window.location.pathname).toBe("/projects/mvp");
    expect(await screen.findByRole("region", { name: "About this project" })).toBeTruthy();
  });

  it("shows other members the project's members and roles in its settings, not the general tab", async () => {
    const projects = responses["/api/workspaces/ws_demo/projects"] as Array<Record<string, unknown>>;
    setOverrides({
      "/api/workspaces/ws_demo/projects": projects.map((project) => ({ ...project, my_role: "editor" })),
    });
    render(<App />);

    const about = await screen.findByRole("region", { name: "About this project" });
    fireEvent.click(within(about).getByRole("button", { name: "Project settings" }));
    expect(await screen.findByRole("button", { name: "Members" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "General" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Add members" })).toBeNull();
    // Integrations hold secrets: their tab is the admins'. Plugins are open to every member.
    expect(screen.queryByRole("button", { name: "Integrations" })).toBeNull();
    expect(screen.getByRole("button", { name: "Plugins" })).toBeTruthy();
    expect(screen.queryByRole("form", { name: "Project settings" })).toBeNull();
  });

  it("sends an old link to the project's members to the members tab of its settings", async () => {
    window.history.replaceState(null, "", "/projects/mvp/members");
    render(<App />);

    await waitFor(() => expect(window.location.pathname).toBe("/projects/mvp/settings"));
    expect(window.location.search).toBe("?tab=members");
    expect((await screen.findByRole("button", { name: "Members" })).getAttribute("aria-current")).toBe("true");
  });

  it("sends an old link to the project's integrations to that tab of its settings, keeping the section", async () => {
    window.history.replaceState(null, "", "/projects/mvp/integrations?section=notifications");
    render(<App />);

    await waitFor(() => expect(window.location.pathname).toBe("/projects/mvp/settings"));
    const search = new URLSearchParams(window.location.search);
    expect(search.get("tab")).toBe("integrations");
    expect(search.get("section")).toBe("notifications");
    expect(await screen.findByPlaceholderText("Slack Incoming Webhook URL")).toBeTruthy();
  });

  it("releases a linked repository after a confirmation, and shows the organization's webhook secret once", async () => {
    let webhook: Record<string, unknown> = { id: null, path: null, url: null, configured: false, created_at: null };
    const made = {
      id: "ghi_1",
      path: "/api/webhooks/github/ghi_1",
      url: "https://pf.example/api/webhooks/github/ghi_1",
      configured: true,
      created_at: "2026-12-27T00:00:00.000Z",
    };
    setOverrides({
      "/api/workspaces/ws_demo/github/repositories": [
        { id: "ghr_1", project_id: "prj_1", owner: "acme", name: "app", repository_url: "https://github.com/acme/app" },
      ],
      "GET /api/workspaces/ws_demo/github/webhook": () => webhook,
      "POST /api/workspaces/ws_demo/github/webhook": () => {
        webhook = made;
        return { ...made, secret: "pfgh_shown_once" };
      },
      "DELETE /api/workspaces/ws_demo/github/repositories/ghr_1": { deleted: true },
    });
    const confirm = vi.fn(() => true);
    vi.stubGlobal("confirm", confirm);
    window.history.replaceState(null, "", "/projects/mvp/settings?tab=integrations");
    render(<App />);

    // The settings page loads on demand.
    await screen.findByText("acme/app", {}, { timeout: 5000 });
    // The GitHub tab reads only what it shows, not the other tabs' lists.
    const requested = (path: string) => vi.mocked(fetch).mock.calls.some(([url]) => String(url).includes(path));
    expect(requested("/api/projects/prj_1/github/events")).toBe(true);
    expect(requested("/api/projects/prj_1/webhook-endpoints")).toBe(false);
    expect(requested("/api/projects/prj_1/notification-channels")).toBe(false);
    fireEvent.click(await screen.findByRole("button", { name: "Unlink repository" }));
    expect(confirm).toHaveBeenCalledWith(expect.stringContaining("acme/app"));
    await waitFor(() =>
      expect(
        vi
          .mocked(fetch)
          .mock.calls.some(
            ([url, init]) =>
              String(url).endsWith("/api/workspaces/ws_demo/github/repositories/ghr_1") && init?.method === "DELETE",
          ),
      ).toBe(true),
    );

    expect(await screen.findByText("No organization webhook secret yet.")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Create secret" }));
    expect(await screen.findByText("pfgh_shown_once")).toBeTruthy();
    expect(await screen.findByText(made.url)).toBeTruthy();
    // Making another one asks first: the current secret stops working.
    confirm.mockReturnValueOnce(false);
    fireEvent.click(await screen.findByRole("button", { name: "Make a new secret" }));
    expect(confirm).toHaveBeenLastCalledWith(expect.stringContaining("stops working"));
  });

  it("switches the UI language to Japanese", async () => {
    render(<App />);

    expect(await screen.findByRole("heading", { name: "Cloudflare Native MVP" })).toBeTruthy();
    // The language is a personal setting: the signed-in card in the sidebar opens them.
    fireEvent.click(screen.getByRole("button", { name: "Personal settings" }));
    fireEvent.change(await screen.findByRole("combobox", { name: "Language" }), { target: { value: "ja" } });
    expect(within(await screen.findByRole("navigation", { name: "組織設定" })).getByText("組織設定")).toBeTruthy();
    switchProject("Cloudflare Native MVP");

    expect(within(screen.getByRole("navigation", { name: "プロジェクトメニュー" })).getByText("概要")).toBeTruthy();
    expect(
      within(screen.getByRole("navigation", { name: "プロジェクトメニュー" })).getByText("タスク一覧"),
    ).toBeTruthy();
    expect(document.documentElement.lang).toBe("ja");
  });

  it("does not offer the pseudo locale, which stays usable when saved", async () => {
    render(<App />);

    expect(await screen.findByRole("heading", { name: "Cloudflare Native MVP" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Personal settings" }));
    const picker = await screen.findByRole("combobox", { name: "Language" });
    expect(within(picker).queryByRole("option", { name: "Pseudo" })).toBeNull();
    expect(within(picker).getByRole("option", { name: "Français" })).toBeTruthy();
    cleanup();

    // A developer who saved it still gets it, and the picker shows it so they can switch back.
    localStorage.setItem("projectflare.locale", "pseudo");
    render(<App />);
    expect(window.location.pathname).toBe("/account");
    expect(document.documentElement.lang).toBe("pseudo");
    const saved = await screen.findByRole("combobox", { name: "[!! Language !!]" });
    expect(within(saved).getByRole("option", { name: "Pseudo" })).toHaveProperty("selected", true);
  });

  it("lets people rename themselves in their personal settings", async () => {
    render(<App />);

    expect(await screen.findByRole("heading", { name: "Cloudflare Native MVP" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Personal settings" }));
    expect(window.location.pathname).toBe("/account");
    const form = await screen.findByRole("form", { name: "Profile" });
    // The email comes from Cloudflare Access: shown as text, not as a field that looks editable.
    expect(within(form).queryByRole("textbox", { name: "Email" })).toBeNull();
    expect(within(form).getByText("local@example.com")).toBeTruthy();
    expect(within(form).getByRole("button", { name: "Save" })).toHaveProperty("disabled", true);
    fireEvent.change(within(form).getByRole("textbox", { name: "Display name" }), { target: { value: "  Ada  " } });
    expect(within(form).getByRole("button", { name: "Save" })).toHaveProperty("disabled", false);
    fireEvent.click(within(form).getByRole("button", { name: "Save" }));
    await waitFor(() => {
      const patch = vi
        .mocked(fetch)
        .mock.calls.find(([url, init]) => String(url).endsWith("/api/me") && init?.method === "PATCH");
      expect(JSON.parse(String(patch?.[1]?.body))).toEqual({ name: "  Ada  " });
    });
    // Where they belong, with their role.
    expect(screen.getByRole("list", { name: "Projects" })).toBeTruthy();
  });

  describe("a rename the server refuses", () => {
    const refusal = () => new Response(JSON.stringify({ error: "invalid_name" }), { status: 400 });

    /** Opens the personal settings and sends a new name; the answer comes when `answer` is called. */
    async function rename() {
      let answer = () => {};
      const api = vi.mocked(fetch).getMockImplementation();
      vi.mocked(fetch).mockImplementation(async (input, init) => {
        if (!String(input).endsWith("/api/me") || init?.method !== "PATCH") return api!(input, init);
        await new Promise<void>((resolve) => {
          answer = resolve;
        });
        return refusal();
      });
      render(<App />);
      expect(await screen.findByRole("heading", { name: "Cloudflare Native MVP" })).toBeTruthy();
      fireEvent.click(screen.getByRole("button", { name: "Personal settings" }));
      const form = await screen.findByRole("form", { name: "Profile" });
      fireEvent.change(within(form).getByRole("textbox", { name: "Display name" }), { target: { value: "Ada" } });
      fireEvent.click(within(form).getByRole("button", { name: "Save" }));
      await waitFor(() => expect(within(form).getByRole("button", { name: "Save" })).toHaveProperty("disabled", true));
      return () => answer();
    }
    // The toast of this failure: the mocked API leaves others (a page's 404) that are not the test's matter.
    const toast = () =>
      screen.queryAllByRole("status").filter((notice) => notice.textContent?.includes("invalid_name"));

    afterEach(() => notify.clear());

    it("is explained next to the name, with no toast as well", async () => {
      const answer = await rename();
      answer();
      expect(await screen.findByText("Enter a display name of 1 to 80 characters.")).toBeTruthy();
      expect(toast()).toHaveLength(0);
    });

    it("is told in the toast when the page was left before the answer came", async () => {
      const answer = await rename();
      window.history.pushState(null, "", "/projects/mvp");
      window.dispatchEvent(new PopStateEvent("popstate"));
      await waitFor(() => expect(screen.queryByRole("form", { name: "Profile" })).toBeNull());
      expect(toast()).toHaveLength(0);
      answer();
      await waitFor(() => expect(toast()).toHaveLength(1));
    });
  });

  it("supports RTL locales", async () => {
    render(<App />);

    expect(await screen.findByRole("heading", { name: "Cloudflare Native MVP" })).toBeTruthy();
    // The language is a personal setting: the signed-in card in the sidebar opens them.
    fireEvent.click(screen.getByRole("button", { name: "Personal settings" }));
    fireEvent.change(await screen.findByRole("combobox", { name: "Language" }), { target: { value: "ar" } });
    // Arabic's translations load first, then the language changes.
    await waitFor(() => expect(document.documentElement.lang).toBe("ar"));
    switchProject("Cloudflare Native MVP");

    expect(
      await within(screen.getByRole("navigation", { name: "التنقل في المشروع" })).findByText("نظرة عامة"),
    ).toBeTruthy();
    expect(document.documentElement.lang).toBe("ar");
    expect(document.documentElement.dir).toBe("rtl");
  });

  it("shows installed plugins and invokes a plugin route", async () => {
    render(<App />);

    expect(await screen.findByRole("heading", { name: "Cloudflare Native MVP" })).toBeTruthy();
    fireEvent.click(
      within(screen.getByRole("navigation", { name: "Project navigation" })).getByRole("button", { name: "Settings" }),
    );
    fireEvent.click(await screen.findByRole("button", { name: "Plugins" }));

    expect(await screen.findByText("Plugin Catalog")).toBeTruthy();
    expect((await screen.findAllByText("ProjectFlare Demo Plugin")).length).toBeGreaterThan(0);

    fireEvent.click(screen.getByRole("button", { name: /Run status/ }));

    expect(await screen.findByText(/projectflare-demo-plugin/)).toBeTruthy();
  });

  it("shows the MCP endpoint as text and opens the token form on demand", async () => {
    setOverrides({ "/api/workspaces/ws_demo/api-tokens": [] });
    window.history.replaceState(null, "", "/account");
    render(<App />);

    expect(await screen.findByText(`${window.location.origin}/mcp`)).toBeTruthy();
    expect(screen.getByRole("button", { name: "Copy: MCP endpoint" })).toBeTruthy();
    expect(screen.queryByRole("form", { name: "Create token" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Create token" }));
    const form = screen.getByRole("form", { name: "Create token" });
    const submit = within(form).getByRole("button", { name: "Create token" });
    expect(submit).toHaveProperty("disabled", true);
    fireEvent.change(within(form).getByRole("textbox", { name: "Name" }), { target: { value: "Laptop" } });
    expect(submit).toHaveProperty("disabled", false);
    fireEvent.click(within(form).getByRole("button", { name: "Cancel" }));
    expect(screen.queryByRole("form", { name: "Create token" })).toBeNull();
  });

  it("creates an AI activity recording token for chosen projects, and labels it in the list", async () => {
    setOverrides({
      "/api/workspaces/ws_demo/api-tokens": [
        {
          id: "tok_1",
          name: "Claude hooks",
          token_prefix: "pf_abc",
          access_level: "write",
          purpose: "ai_activity",
          project_ids: ["prj_1"],
          expires_at: "2099-01-01T00:00:00.000Z",
          last_used_at: null,
          revoked_at: null,
          created_at: "2026-12-01T00:00:00.000Z",
        },
      ],
      "POST /api/workspaces/ws_demo/api-tokens": () => ({ token: "pf_new", api_token: { id: "tok_2" } }),
    });
    window.history.replaceState(null, "", "/account");
    render(<App />);

    const list = await screen.findByRole("list", { name: "API tokens (Remote MCP)" });
    expect(within(list).getByText("AI activity recording")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Create token" }));
    const form = screen.getByRole("form", { name: "Create token" });
    fireEvent.change(within(form).getByRole("combobox", { name: "Purpose" }), { target: { value: "ai_activity" } });
    // A recording token only reports: no access level, and no "every project".
    expect(within(form).queryByRole("combobox", { name: "Access" })).toBeNull();
    expect(within(form).queryByRole("checkbox", { name: "All projects" })).toBeNull();
    fireEvent.change(within(form).getByRole("textbox", { name: "Name" }), { target: { value: "Hooks" } });
    fireEvent.click(within(form).getByRole("checkbox", { name: "Cloudflare Native MVP" }));
    fireEvent.click(within(form).getByRole("button", { name: "Create token" }));
    await waitFor(() => {
      const post = vi
        .mocked(fetch)
        .mock.calls.find(([url, init]) => String(url).endsWith("/api-tokens") && init?.method === "POST");
      expect(JSON.parse(String(post?.[1]?.body))).toEqual({
        name: "Hooks",
        purpose: "ai_activity",
        accessLevel: "write",
        projectIds: ["prj_1"],
        expiresInDays: 90,
      });
    });
  });
});
