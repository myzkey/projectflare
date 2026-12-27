import { describe, expect, it } from "vitest";
import { createQueryClient } from "../apps/web/src/shared/api/query-client";

/** Whether leaving the page now would be asked about. */
function leavingAsks(page: EventTarget) {
  const event = new Event("beforeunload", { cancelable: true });
  page.dispatchEvent(event);
  return event.defaultPrevented;
}

function deferred() {
  let resolve = () => {};
  let reject = (_error: Error) => {};
  const promise = new Promise<void>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

const tick = () => new Promise((resolve) => setTimeout(resolve, 0));

describe("leaving the page while a change is being saved", () => {
  it("is asked about while the request is on its way, not after", async () => {
    const page = new EventTarget();
    const queryClient = createQueryClient(page);
    expect(leavingAsks(page)).toBe(false);
    const request = deferred();
    const refetch = deferred();
    const saving = queryClient
      .getMutationCache()
      // Like the app's mutations: onSettled waits for what the change invalidated.
      .build(queryClient, { mutationFn: () => request.promise, onSettled: () => refetch.promise })
      .execute(undefined);
    await tick();
    expect(leavingAsks(page)).toBe(true);

    request.resolve();
    await tick();
    // Saved: the reload of the list that follows loses nothing if the page is left.
    expect(queryClient.isMutating()).toBe(1);
    expect(leavingAsks(page)).toBe(false);
    refetch.resolve();
    await saving;
  });

  it("stops asking when the request fails, and asks until the last of several is done", async () => {
    const page = new EventTarget();
    const queryClient = createQueryClient(page);
    const first = deferred();
    const second = deferred();
    const run = (promise: Promise<void>) =>
      queryClient
        .getMutationCache()
        .build(queryClient, { mutationFn: () => promise, meta: { handlesError: true } })
        .execute(undefined)
        .catch(() => {});
    const firstDone = run(first.promise);
    const secondDone = run(second.promise);
    await tick();
    expect(leavingAsks(page)).toBe(true);

    first.reject(new Error("offline"));
    await firstDone;
    expect(leavingAsks(page)).toBe(true);
    second.resolve();
    await secondDone;
    expect(leavingAsks(page)).toBe(false);
  });
});
