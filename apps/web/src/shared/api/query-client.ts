import { MutationCache, QueryCache, QueryClient } from "@tanstack/react-query";
import { notify } from "@/shared/lib/notify";

/**
 * Server state lives in TanStack Query: each entity slice owns its queries, and a mutation
 * invalidates what it changed. A failed request shows its message in the app's toast.
 * `page` is where leaving is asked about while a change is being saved (see confirmLeavingWhileSaving).
 */
export function createQueryClient(page: EventTarget | undefined = globalThis.window) {
  const report = (error: unknown) => notify.error(error);
  const saving = page ? confirmLeavingWhileSaving(page) : undefined;
  // The mutations whose component went away (a closed dialog, another page) while the request was on its way.
  const abandoned = new WeakSet<object>();
  const mutationCache = new MutationCache({
    onMutate: (_variables, mutation) => saving?.start(mutation),
    onSuccess: (_data, _variables, _context, mutation) => saving?.done(mutation),
    // A mutation with meta.handlesError shows its own, more specific message: where it was called, which no longer
    // happens once that component is gone. Then the toast says it, so that one notice shows either way.
    onError: (error, _variables, _context, mutation) => {
      saving?.done(mutation);
      if (!mutation.meta?.handlesError || abandoned.has(mutation)) report(error);
    },
  });
  // Unmounting leaves the hook's observer without listeners; one that only moved on to its next call still has them.
  mutationCache.subscribe((event) => {
    if (event.type === "observerRemoved" && !event.observer.hasListeners()) abandoned.add(event.mutation);
  });
  return new QueryClient({
    queryCache: new QueryCache({ onError: report }),
    mutationCache,
    defaultOptions: {
      queries: { retry: false, refetchOnWindowFocus: false, staleTime: 10_000 },
      mutations: { retry: false },
    },
  });
}

/**
 * Asks before the page is left (reload, close, another site) while a change is on its way to the server. Changes show
 * at once (a new status is in the list before the server has it), so leaving then would cancel the request and lose
 * the change without a word. Only the request counts, not the reload of what it changed that follows, and the
 * listener is only there while something is being sent.
 */
function confirmLeavingWhileSaving(page: EventTarget) {
  const sending = new Set<unknown>();
  const warn = (event: Event) => {
    event.preventDefault();
    // Older browsers ask only when returnValue is set.
    (event as BeforeUnloadEvent).returnValue = true;
  };
  return {
    start(mutation: unknown) {
      if (sending.size === 0) page.addEventListener("beforeunload", warn);
      sending.add(mutation);
    },
    done(mutation: unknown) {
      if (!sending.delete(mutation) || sending.size > 0) return;
      page.removeEventListener("beforeunload", warn);
    },
  };
}
