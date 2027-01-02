// @vitest-environment jsdom

import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useMoveWikiPage, useWikiPages } from "@/entities/wiki-page";
import { notify } from "@/shared/lib";
import { StoryProviders } from "@/shared/storybook";
import { reply, stubApi } from "./support/app";

const page = (id: string, parent: string | null = null) => ({ id, parent_page_id: parent, title: id, revision: 1 });
/** The project's pages as first read, in tree order among siblings. */
const pages = [page("intro"), page("guides"), page("setup", "guides"), page("deploy", "guides"), page("notes")];

/**
 * The project's page tree (useWikiPages) and the move (useMoveWikiPage), against an API whose list reads after the
 * first wait for `finishRead` (so the tree shown meanwhile is what the move made of it) and whose move waits for
 * `answerMove`.
 */
function wiki() {
  let reads = 0;
  let finishRead = (_pages: unknown[]) => {};
  const later = new Promise<unknown[]>((resolve) => {
    finishRead = resolve;
  });
  let answerMove = (_response: Response) => {};
  const moved = new Promise<Response>((resolve) => {
    answerMove = resolve;
  });
  const sent: unknown[] = [];
  stubApi(async (url, init) => {
    if (url === "/api/projects/prj_1/wiki") return reply(reads++ === 0 ? pages : await later);
    if (init?.method === "PATCH") {
      sent.push([url, JSON.parse(String(init.body))]);
      return moved;
    }
    return undefined;
  });
  const wrapper = ({ children }: { children: ReactNode }) => <StoryProviders locale="en">{children}</StoryProviders>;
  const { result } = renderHook(() => ({ tree: useWikiPages("prj_1"), move: useMoveWikiPage("prj_1") }), { wrapper });
  /** The tree as shown: each page's id, under its parent's. */
  const shown = () => result.current.tree.pages.map((item) => [item.parent_page_id, item.id].filter(Boolean).join("/"));
  const move = (pageId: string, parentPageId: string | null, beforePageId: string | null) =>
    act(() => result.current.move.mutate({ pageId, parentPageId, beforePageId }));
  return { shown, move, sent, answerMove, finishRead, reads: () => reads };
}

const asRead = ["intro", "guides", "guides/setup", "guides/deploy", "notes"];

describe("moving a wiki page", () => {
  afterEach(() => {
    cleanup();
    act(() => notify.clear());
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it("puts the page before the one named, under its new parent, before the server has answered", async () => {
    const { shown, move, sent } = wiki();
    await waitFor(() => expect(shown()).toEqual(asRead));
    move("notes", "guides", "deploy");
    await waitFor(() => expect(shown()).toEqual(["intro", "guides", "guides/setup", "guides/notes", "guides/deploy"]));
    expect(sent).toEqual([["/api/wiki/notes/parent", { parentPageId: "guides", beforePageId: "deploy" }]]);
  });

  it("puts the page after the others when no page is named, at the top or under a parent", async () => {
    const top = wiki();
    await waitFor(() => expect(top.shown()).toEqual(asRead));
    top.move("setup", null, null);
    await waitFor(() => expect(top.shown()).toEqual(["intro", "guides", "guides/deploy", "notes", "setup"]));
    expect(top.sent).toEqual([["/api/wiki/setup/parent", { parentPageId: null, beforePageId: null }]]);
    cleanup();

    const under = wiki();
    await waitFor(() => expect(under.shown()).toEqual(asRead));
    under.move("intro", "guides", null);
    await waitFor(() =>
      expect(under.shown()).toEqual(["guides", "guides/setup", "guides/deploy", "notes", "guides/intro"]),
    );
  });

  it("puts the page at the end when the page named is not in the tree", async () => {
    const { shown, move } = wiki();
    await waitFor(() => expect(shown()).toEqual(asRead));
    move("intro", null, "gone");
    await waitFor(() => expect(shown()).toEqual(["guides", "guides/setup", "guides/deploy", "notes", "intro"]));
  });

  it("leaves the tree alone for a page that is not in it", async () => {
    const { shown, move, sent } = wiki();
    await waitFor(() => expect(shown()).toEqual(asRead));
    move("gone", "guides", null);
    await waitFor(() => expect(sent).toHaveLength(1));
    expect(shown()).toEqual(asRead);
  });

  it("puts the tree back when the server refuses, says so once, and reads the tree again", async () => {
    const reported = vi.spyOn(notify, "error");
    const { shown, move, answerMove, finishRead, reads } = wiki();
    await waitFor(() => expect(shown()).toEqual(asRead));
    move("guides", "notes", null);
    await waitFor(() => expect(shown()).toEqual(["intro", "guides/setup", "guides/deploy", "notes", "notes/guides"]));

    await act(async () => answerMove(reply({ error: "wiki_parent_cycle" }, 400)));
    // Back as it was before the tree has been read again.
    await waitFor(() => expect(shown()).toEqual(asRead));
    await waitFor(() => expect(reads()).toBe(2));
    expect(reported.mock.calls.map(([error]) => (error as { code?: string }).code)).toEqual(["wiki_parent_cycle"]);

    // The tree as the server has it takes its place.
    await act(async () => finishRead([page("notes"), page("intro")]));
    await waitFor(() => expect(shown()).toEqual(["notes", "intro"]));
    expect(reported).toHaveBeenCalledTimes(1);
  });

  it("reads the tree again once the move is saved", async () => {
    const { shown, move, answerMove, finishRead, reads } = wiki();
    await waitFor(() => expect(shown()).toEqual(asRead));
    move("notes", null, "intro");
    await waitFor(() => expect(shown()).toEqual(["notes", "intro", "guides", "guides/setup", "guides/deploy"]));
    expect(reads()).toBe(1);

    await act(async () => answerMove(reply(page("notes"))));
    await waitFor(() => expect(reads()).toBe(2));
    await act(async () => finishRead([page("notes"), page("intro")]));
    await waitFor(() => expect(shown()).toEqual(["notes", "intro"]));
  });
});
