// @vitest-environment jsdom

// First, so the editor loads with what it needs of the DOM (see the file).
import "./support/editor-dom";
import { composeStories, setProjectAnnotations } from "@storybook/react-vite";
import { setupServer } from "msw/node";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import preview, { type MswParameters } from "../.storybook/preview";

// The catalogue's decorators and parameters, and Storybook's own (mocks reset before each story).
setProjectAnnotations([preview]);

// Every story of packages/ui and apps/web: each one renders, and its play function (if any) runs as in Storybook.
const modules = import.meta.glob<Parameters<typeof composeStories>[0]>(
  ["../packages/ui/src/**/*.stories.tsx", "../apps/web/src/**/*.stories.tsx"],
  { eager: true },
);

type RunnableStory = { run(): Promise<void>; parameters: MswParameters };

const stories = Object.entries(modules).flatMap(([path, module]) => {
  const title = (module.default as { title?: string } | undefined)?.title ?? path;
  const composed = composeStories(module) as Record<string, RunnableStory>;
  return Object.entries(composed).map(([name, story]): [string, RunnableStory] => [`${title} › ${name}`, story]);
});

// The API, as each story's MSW handlers answer it in Storybook; a request no handler answers fails the story.
const unhandled: string[] = [];
const server = setupServer();
beforeAll(() =>
  server.listen({
    onUnhandledFrame: async ({ frame, defaults }) => {
      unhandled.push(await frame.getUnhandledMessage());
      defaults.error();
    },
  }),
);
afterEach(() => {
  server.resetHandlers();
  unhandled.length = 0;
});
afterAll(() => server.close());

describe("component stories", () => {
  it("finds the stories", () => {
    expect(Object.keys(modules).length).toBeGreaterThanOrEqual(20);
  });

  it.each(stories)("%s", async (_name, story) => {
    server.use(...(story.parameters.msw?.handlers ?? []));
    await expect(story.run()).resolves.toBeUndefined();
    expect(unhandled, "requests without an MSW handler").toEqual([]);
  });
});
