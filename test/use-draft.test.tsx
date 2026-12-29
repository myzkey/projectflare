// @vitest-environment jsdom

import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Draft } from "../apps/web/src/shared/lib/draft-store";
import { useDraft } from "../apps/web/src/shared/lib/use-draft";

const emergencyKey = (key: string) => `projectflare:draft:${key}`;

let edit = { title: "", markdown: "" };
const draftOf = (key: string): Draft => ({ key, baseRevision: null, ...edit, updatedAt: Date.now() });

function useForm(key: string, recover: (draft: Draft) => "discard" | "offer" | "conflict", onSaved = () => {}) {
  return useDraft({ key, startsWith: "", recover, read: () => draftOf(key), onSaved });
}

beforeEach(() => {
  edit = { title: "", markdown: "" };
  localStorage.clear();
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("useDraft", () => {
  it("saves a moment after a change and offers the draft back on the next visit", async () => {
    vi.useFakeTimers();
    const onSaved = vi.fn();
    const first = renderHook(() => useForm("form:offer", () => "offer", onSaved));
    edit = { title: "Plan", markdown: "first" };
    act(() => first.result.current.changed());
    await act(() => vi.advanceTimersByTimeAsync(599));
    expect(onSaved).not.toHaveBeenCalled();
    await act(() => vi.advanceTimersByTimeAsync(1));
    expect(onSaved).toHaveBeenCalledOnce();
    first.unmount();
    vi.useRealTimers();

    const next = renderHook(() => useForm("form:offer", () => "conflict"));
    await waitFor(() => expect(next.result.current.recovery?.conflict).toBe(true));
    expect(next.result.current.recovery?.draft).toMatchObject({ title: "Plan", markdown: "first" });
    let restored: Draft | null = null;
    act(() => {
      restored = next.result.current.restore();
    });
    expect(restored).toMatchObject({ markdown: "first" });
    expect(next.result.current.recovery).toBeNull();
  });

  it("drops a found draft that holds nothing new", async () => {
    edit = { title: "Same", markdown: "same" };
    localStorage.setItem(emergencyKey("form:same"), JSON.stringify(draftOf("form:same")));
    const recover = vi.fn(() => "discard" as const);
    const { result } = renderHook(() => useForm("form:same", recover));
    await waitFor(() => expect(recover).toHaveBeenCalled());
    await waitFor(() => expect(localStorage.getItem(emergencyKey("form:same"))).toBeNull());
    expect(result.current.recovery).toBeNull();
  });

  it("writes a synchronous copy when the page is hidden, only after a change", () => {
    const { result } = renderHook(() => useForm("form:hide", () => "offer"));
    window.dispatchEvent(new Event("pagehide"));
    expect(localStorage.getItem(emergencyKey("form:hide"))).toBeNull();

    edit = { title: "Typed", markdown: "unsaved" };
    act(() => result.current.changed());
    window.dispatchEvent(new Event("pagehide"));
    expect(JSON.parse(localStorage.getItem(emergencyKey("form:hide")) ?? "null")).toMatchObject({
      markdown: "unsaved",
    });
  });

  it("keeps nothing once cleared, until the next change", async () => {
    vi.useFakeTimers();
    const onSaved = vi.fn();
    const { result } = renderHook(() => useForm("form:clear", () => "offer", onSaved));
    edit = { title: "Typed", markdown: "saved soon" };
    act(() => result.current.changed());
    act(() => result.current.clear());
    await act(() => vi.advanceTimersByTimeAsync(1000));
    expect(onSaved).not.toHaveBeenCalled();
    window.dispatchEvent(new Event("pagehide"));
    expect(localStorage.getItem(emergencyKey("form:clear"))).toBeNull();
  });

  it("keeps what is typed after the offered draft is dismissed", async () => {
    edit = { title: "Old", markdown: "old" };
    localStorage.setItem(emergencyKey("form:dismiss"), JSON.stringify(draftOf("form:dismiss")));
    const { result } = renderHook(() => useForm("form:dismiss", () => "offer"));
    await waitFor(() => expect(result.current.recovery).not.toBeNull());
    edit = { title: "New", markdown: "new" };
    act(() => result.current.changed());
    act(() => result.current.dismiss());
    expect(result.current.recovery).toBeNull();
    window.dispatchEvent(new Event("pagehide"));
    expect(JSON.parse(localStorage.getItem(emergencyKey("form:dismiss")) ?? "null")).toMatchObject({ markdown: "new" });
  });
});
