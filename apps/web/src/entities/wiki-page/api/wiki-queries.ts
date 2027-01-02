import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  api,
  type WikiPageBody,
  type WikiPageSummary,
  type WikiRevision,
  projectQueryKey,
  projectSegment,
} from "@/shared/api";

const noPages: WikiPageSummary[] = [];
const noRevisions: WikiRevision[] = [];
const wikiKey = (projectId: string | null) => projectQueryKey(projectId, projectSegment.wiki);

/** The project's pages without their bodies (the tree). */
export function useWikiPages(projectId: string | null) {
  const query = useQuery({
    queryKey: wikiKey(projectId),
    queryFn: () => api.wikiPageSummaries(projectId ?? ""),
    enabled: Boolean(projectId),
  });
  return { pages: query.data ?? noPages, isPending: query.isPending };
}

/** One page with its body: only the open page's is read. */
export function useWikiPage(pageId: string | null) {
  const query = useQuery({
    queryKey: ["wiki", pageId],
    queryFn: () => api.wikiPage(pageId ?? ""),
    enabled: Boolean(pageId),
  });
  return query.data && query.data.id === pageId ? query.data : null;
}

export function useWikiRevisions(pageId: string | null) {
  const query = useQuery({
    queryKey: ["wiki", pageId, "revisions"],
    queryFn: () => api.wikiRevisions(pageId ?? ""),
    enabled: Boolean(pageId),
  });
  return query.data ?? noRevisions;
}

/** One revision with its body, read when it is needed (the history list has no bodies). */
export function useWikiRevision(pageId: string | null, revisionId: string | null) {
  const query = useQuery({
    queryKey: ["wiki", pageId, "revisions", revisionId],
    queryFn: () => api.wikiRevision(pageId ?? "", revisionId ?? ""),
    enabled: Boolean(pageId && revisionId),
    // A revision never changes.
    staleTime: Number.POSITIVE_INFINITY,
  });
  return { revision: query.data ?? null, isPending: query.isPending && Boolean(pageId && revisionId) };
}

/** Creates a page (no id) or saves a new revision of one; resolves to the saved page. */
export function useSaveWikiPage(projectId: string | null) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ pageId, body }: { pageId: string | null; body: WikiPageBody }) =>
      api.saveWikiPage(projectId ?? "", pageId, body),
    // The page's form shows a conflict as a comparison, and says anything else itself.
    meta: { handlesError: true },
    onSuccess: (page) =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: wikiKey(projectId) }),
        queryClient.invalidateQueries({ queryKey: ["wiki", page.id] }),
      ]),
  });
}

/** Puts an earlier version back as a new revision; fails with 409 if the page changed meanwhile. */
export function useRestoreWikiRevision(projectId: string | null) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: { pageId: string; revisionId: string; expectedRevision: number }) =>
      api.restoreWikiRevision(input.pageId, input.revisionId, input.expectedRevision),
    onSuccess: (page) =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: wikiKey(projectId) }),
        queryClient.invalidateQueries({ queryKey: ["wiki", page.id] }),
      ]),
  });
}

/** Puts a page under another (or at the top, null): the tree changes at once, and back if the server refuses. */
export function useMoveWikiPage(projectId: string | null) {
  const queryClient = useQueryClient();
  const key = wikiKey(projectId);
  return useMutation({
    mutationFn: (input: { pageId: string; parentPageId: string | null; beforePageId: string | null }) =>
      api.moveWikiPage(input.pageId, input.parentPageId, input.beforePageId),
    onMutate: async ({ pageId, parentPageId, beforePageId }) => {
      await queryClient.cancelQueries({ queryKey: key });
      const previous = queryClient.getQueryData<WikiPageSummary[]>(key);
      // The list is in tree order among siblings: the page goes before `beforePageId`, or after its new siblings.
      queryClient.setQueryData<WikiPageSummary[]>(key, (pages) => {
        if (!pages) return pages;
        const page = pages.find((item) => item.id === pageId);
        if (!page) return pages;
        const rest = pages.filter((item) => item.id !== pageId);
        const moved = { ...page, parent_page_id: parentPageId };
        const before = beforePageId ? rest.findIndex((item) => item.id === beforePageId) : -1;
        rest.splice(before < 0 ? rest.length : before, 0, moved);
        return rest;
      });
      return { previous };
    },
    onError: (_error, _input, context) => queryClient.setQueryData(key, context?.previous),
    onSettled: () => queryClient.invalidateQueries({ queryKey: key }),
  });
}
