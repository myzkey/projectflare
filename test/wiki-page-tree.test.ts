import { describe, expect, it } from "vitest";
import { pageAncestors, pageAndDescendants, pageTree } from "../apps/web/src/entities/wiki-page/lib/page-tree";
import type { WikiPageSummary } from "../apps/web/src/shared/api";

// A page as the list gives it: id, parent, title and revision only.
const page = (id: string, parent: string | null = null): WikiPageSummary => ({
  id,
  parent_page_id: parent,
  title: id,
  revision: 1,
});

describe("the wiki's page tree", () => {
  const pages = [page("intro"), page("design"), page("urls", "design"), page("parts", "design"), page("deep", "urls")];

  it("lists each page followed by the pages under it, siblings in the order received", () => {
    expect(pageTree(pages).map((row) => [row.page.id, row.depth, row.hasChildren])).toEqual([
      ["intro", 0, false],
      ["design", 0, true],
      ["urls", 1, true],
      ["deep", 2, false],
      ["parts", 1, false],
    ]);
  });

  it("shows the pages under a page only when it is open", () => {
    expect(pageTree(pages, new Set()).map((row) => row.page.id)).toEqual(["intro", "design"]);
    expect(pageTree(pages, new Set(["design"])).map((row) => row.page.id)).toEqual([
      "intro",
      "design",
      "urls",
      "parts",
    ]);
    // A page under a closed one stays hidden even when it is open itself.
    expect(pageTree(pages, new Set(["urls"])).map((row) => row.page.id)).toEqual(["intro", "design"]);
    expect(pageTree(pages, new Set(["design", "urls"])).map((row) => row.page.id)).toEqual(
      pageTree(pages).map((row) => row.page.id),
    );
  });

  it("puts pages with a missing parent, or in a loop, at the top", () => {
    const odd = [page("orphan", "gone"), page("a", "b"), page("b", "a"), page("self", "self")];
    expect(pageTree(odd).map((row) => [row.page.id, row.depth])).toEqual([
      ["orphan", 0],
      ["a", 0],
      ["b", 0],
      ["self", 0],
    ]);
    expect(pageAncestors(odd, odd[1])).toEqual([]);
  });

  it("puts a page whose way up leads into a loop at the top, and keeps the rest of the tree", () => {
    const odd = [page("a", "b"), page("b", "a"), page("c", "a"), page("top"), page("under", "top")];
    expect(pageTree(odd).map((row) => [row.page.id, row.depth])).toEqual([
      ["a", 0],
      ["b", 0],
      ["c", 0],
      ["top", 0],
      ["under", 1],
    ]);
  });

  it("finds a page and every page under it", () => {
    expect([...pageAndDescendants(pages, "design")].sort()).toEqual(["deep", "design", "parts", "urls"]);
    expect([...pageAndDescendants(pages, "intro")]).toEqual(["intro"]);
    const loop = [page("a", "b"), page("b", "a")];
    expect([...pageAndDescendants(loop, "a")].sort()).toEqual(["a", "b"]);
  });

  it("builds a tree of 10,000 pages quickly, whether side by side or one under another", () => {
    // Both were quadratic before: siblings copied their list once per page, and each page walked to the top.
    const flat = Array.from({ length: 10_000 }, (_, index) => page(`p${index}`, index === 0 ? null : "p0"));
    const chain = Array.from({ length: 10_000 }, (_, index) => page(`c${index}`, index === 0 ? null : `c${index - 1}`));
    const started = performance.now();
    const flatRows = pageTree(flat);
    const chainRows = pageTree(chain);
    const ancestors = pageAncestors(chain, chain[9_999]);
    const under = pageAndDescendants(chain, "c0");
    // Generous for a slow machine: the old code took seconds on the chain.
    expect(performance.now() - started).toBeLessThan(1_000);
    expect(flatRows.map((row) => row.page.id)).toEqual(flat.map((item) => item.id));
    expect(flatRows.slice(0, 2).map((row) => row.depth)).toEqual([0, 1]);
    expect(chainRows.at(-1)).toMatchObject({ depth: 9_999, hasChildren: false });
    expect(ancestors).toHaveLength(9_999);
    expect(under.size).toBe(10_000);
    // Closed, only the top shows.
    expect(pageTree(flat, new Set()).map((row) => row.page.id)).toEqual(["p0"]);
  });

  it("gives the path from the top to a page", () => {
    expect(pageAncestors(pages, pages[4]).map((item) => item.id)).toEqual(["design", "urls"]);
    expect(pageAncestors(pages, pages[0])).toEqual([]);
  });
});
