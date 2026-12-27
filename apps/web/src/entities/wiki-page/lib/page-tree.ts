import type { WikiPageSummary } from "@/shared/api";

export type PageTreeRow = {
  page: WikiPageSummary;
  depth: number;
  /** Whether other pages sit under it. */
  hasChildren: boolean;
};

/**
 * Each page's place in the tree: its parent, or null for a page shown at the top, and the pages under each place in
 * the order the server sent them. A page whose parent is missing, is itself, or leads up into a loop goes to the
 * top. Linear in the number of pages: each page's way up is walked once.
 */
function pagePlaces(pages: WikiPageSummary[]) {
  const byId = new Map(pages.map((page) => [page.id, page]));
  // Whether walking up from a page reaches a loop, settled for every page on each walk.
  const loops = new Map<string, boolean>();
  for (const page of pages) {
    const path: string[] = [];
    const onPath = new Set<string>();
    let current: WikiPageSummary | undefined = page;
    let result = false;
    while (current) {
      const known = loops.get(current.id);
      if (known !== undefined) {
        result = known;
        break;
      }
      if (onPath.has(current.id)) {
        result = true;
        break;
      }
      path.push(current.id);
      onPath.add(current.id);
      current = current.parent_page_id ? byId.get(current.parent_page_id) : undefined;
    }
    for (const id of path) loops.set(id, result);
  }
  const children = new Map<string | null, WikiPageSummary[]>();
  for (const page of pages) {
    const parent = page.parent_page_id ?? null;
    const place = parent && byId.has(parent) && !loops.get(page.id) ? parent : null;
    const siblings = children.get(place);
    if (siblings) siblings.push(page);
    else children.set(place, [page]);
  }
  return children;
}

/**
 * The wiki's pages as a tree in reading order: each page followed by the pages under it, siblings in the order
 * the server sent them. A page whose parent is missing (or that would loop back to itself) is shown at the top.
 * Pages under a page that is not in `expanded` are left out ("all", the default, shows every page).
 */
export function pageTree(pages: WikiPageSummary[], expanded: ReadonlySet<string> | "all" = "all"): PageTreeRow[] {
  const children = pagePlaces(pages);
  const rows: PageTreeRow[] = [];
  // Depth-first without recursion, so a very deep wiki cannot run out of stack: siblings go on reversed.
  const stack: { page: WikiPageSummary; depth: number }[] = [];
  const pushChildren = (parent: string | null, depth: number) => {
    const under = children.get(parent) ?? [];
    for (let index = under.length - 1; index >= 0; index--) stack.push({ page: under[index], depth });
  };
  pushChildren(null, 0);
  while (stack.length) {
    const { page, depth } = stack.pop() as { page: WikiPageSummary; depth: number };
    const hasChildren = children.has(page.id);
    rows.push({ page, depth, hasChildren });
    if (hasChildren && (expanded === "all" || expanded.has(page.id))) pushChildren(page.id, depth + 1);
  }
  return rows;
}

/** The pages above this one, from the top down (not including it). */
export function pageAncestors(pages: WikiPageSummary[], page: WikiPageSummary): WikiPageSummary[] {
  const byId = new Map(pages.map((item) => [item.id, item]));
  const path: WikiPageSummary[] = [];
  const seen = new Set([page.id]);
  let parent = page.parent_page_id ? byId.get(page.parent_page_id) : undefined;
  while (parent) {
    // A loop has no top: the tree shows such pages at the top, so the path is empty too.
    if (seen.has(parent.id)) return [];
    seen.add(parent.id);
    path.push(parent);
    parent = parent.parent_page_id ? byId.get(parent.parent_page_id) : undefined;
  }
  return path.reverse();
}

/** The page and every page under it, at any depth: where it cannot be moved to. */
export function pageAndDescendants(pages: WikiPageSummary[], pageId: string): Set<string> {
  const under = new Map<string, string[]>();
  for (const page of pages) {
    if (!page.parent_page_id) continue;
    const siblings = under.get(page.parent_page_id);
    if (siblings) siblings.push(page.id);
    else under.set(page.parent_page_id, [page.id]);
  }
  const found = new Set([pageId]);
  const queue = [pageId];
  while (queue.length) {
    for (const child of under.get(queue.pop() as string) ?? []) {
      if (!found.has(child)) {
        found.add(child);
        queue.push(child);
      }
    }
  }
  return found;
}
