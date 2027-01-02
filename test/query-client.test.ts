import { ApiError, knownErrorKey } from "@/shared/api";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createQueryClient } from "../apps/web/src/shared/api/query-client";
import { notify } from "../apps/web/src/shared/lib/notify";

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

describe("a failed change", () => {
  afterEach(() => vi.restoreAllMocks());

  const fail = (meta?: { handlesError: true }) => {
    const queryClient = createQueryClient(new EventTarget());
    const failure = new ApiError("category_name_taken", 409, "/api/x");
    const onError = vi.fn();
    const done = queryClient
      .getMutationCache()
      .build(queryClient, { mutationFn: () => Promise.reject(failure), meta, onError })
      .execute(undefined)
      .catch(() => {});
    return { done, failure, onError };
  };

  it("is told in the app's toast", async () => {
    const report = vi.spyOn(notify, "error").mockImplementation(() => {});
    const { done, failure } = fail();
    await done;
    expect(report.mock.calls).toEqual([[failure]]);
  });

  it("is left to the caller that says it in its own words: one notice, not two", async () => {
    const report = vi.spyOn(notify, "error").mockImplementation(() => {});
    const { done, failure, onError } = fail({ handlesError: true });
    await done;
    expect(report).not.toHaveBeenCalled();
    expect(onError.mock.calls[0]?.[0]).toBe(failure);
  });
});

describe("the message key of a failure", () => {
  const codes = ["category_name_taken", "category_color_invalid"] as const;

  it("is its code when the namespace has words for it", () => {
    expect(knownErrorKey(codes, new ApiError("category_name_taken", 409, "/api/x"))).toBe("errors.category_name_taken");
  });

  it('is "failed" for another code, or for what is not an API error', () => {
    expect(knownErrorKey(codes, new ApiError("forbidden", 403, "/api/x"))).toBe("errors.failed");
    expect(knownErrorKey(codes, new Error("category_name_taken"))).toBe("errors.failed");
    expect(knownErrorKey(codes, undefined)).toBe("errors.failed");
  });
});
