import type { Preview } from "@storybook/react-vite";
import type { RequestHandler } from "msw";
import type { SetupWorker } from "msw/browser";
import { type Locale, selectableLocales } from "@/shared/i18n";
import { StoryProviders } from "@/shared/storybook";
import "../packages/ui/src/styles.css";

/** A story's API mocks, as `parameters.msw.handlers` (test/stories.test.tsx applies the same ones in vitest). */
export type MswParameters = { msw?: { handlers?: RequestHandler[] } };

let worker: Promise<SetupWorker> | null = null;

/** Starts MSW's service worker once, in the browser only; requests to /api that no story handles are errors. */
function startWorker() {
  worker ??= import("msw/browser").then(async ({ setupWorker }) => {
    const started = setupWorker();
    await started.start({
      quiet: true,
      onUnhandledFrame: ({ frame, defaults }) => {
        if ("request" in frame && new URL((frame.request as Request).url).pathname.startsWith("/api/"))
          defaults.error();
      },
    });
    return started;
  });
  return worker;
}

/**
 * How wide a story's canvas is, as `parameters.width`: apps/web keeps styling out of its own files
 * (test/ui-boundary.test.ts), so its stories pick a width here rather than wrapping themselves in a class.
 */
const widthClass = { narrow: "max-w-xs", medium: "max-w-xl", wide: "max-w-2xl" } as const;

/** Shared by the catalogue and the play tests in vitest (test/stories.test.tsx). */
const preview: Preview = {
  parameters: {
    layout: "fullscreen",
    controls: { expanded: true },
  },
  globalTypes: {
    locale: {
      description: "Language of the app's components",
      toolbar: { title: "Language", icon: "globe", items: [...selectableLocales], dynamicTitle: true },
    },
  },
  initialGlobals: { locale: "en" },
  loaders: [
    async ({ parameters }) => {
      // Vitest has no service worker: the test file serves the same handlers with msw/node.
      if (typeof navigator === "undefined" || !("serviceWorker" in navigator)) return {};
      const started = await startWorker();
      started.resetHandlers(...((parameters as MswParameters).msw?.handlers ?? []));
      return {};
    },
  ],
  decorators: [
    // The app's providers (translations, queries, URL state), and the page background and body text.
    (Story, { globals, parameters }) => (
      <StoryProviders locale={(globals.locale as Locale | undefined) ?? "en"}>
        <div className="min-h-dvh bg-bg p-6 font-sans text-base text-fg">
          <div className={widthClass[parameters.width as keyof typeof widthClass] ?? ""}>
            <Story />
          </div>
        </div>
      </StoryProviders>
    ),
  ],
};

export default preview;
