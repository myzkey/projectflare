// @vitest-environment jsdom

import { ApiError } from "@/shared/api";
import { act, cleanup, render, renderHook, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createI18n, registeredNamespaces } from "@/shared/i18n";
import { AppNotices } from "../apps/web/src/widgets/app-layout/ui/app-notices";
import { notify, successNoticeMs, useNotice } from "../apps/web/src/shared/lib/notify";

describe("app notices", () => {
  afterEach(() => {
    act(() => notify.clear());
    vi.useRealTimers();
  });

  it("lets a success go by itself, and keeps an error until it is dismissed", () => {
    vi.useFakeTimers();
    const { result } = renderHook(() => useNotice());

    act(() => notify.success("Link copied"));
    expect(result.current?.text).toBe("Link copied");
    act(() => vi.advanceTimersByTime(successNoticeMs));
    expect(result.current).toBeNull();

    act(() => notify.error("Could not save"));
    act(() => vi.advanceTimersByTime(successNoticeMs * 3));
    expect(result.current?.text).toBe("Could not save");
  });

  it("does not let an earlier success's timer close a newer notice", () => {
    vi.useFakeTimers();
    const { result } = renderHook(() => useNotice());
    act(() => notify.success("First"));
    act(() => vi.advanceTimersByTime(successNoticeMs - 100));
    act(() => notify.error("Then an error"));
    act(() => vi.advanceTimersByTime(1000));
    expect(result.current?.text).toBe("Then an error");
  });

  describe("a failed request", () => {
    afterEach(cleanup);

    // createI18n makes its instance the one react-i18next uses, so no provider is needed here.
    const showIn = (locale: "ja" | "en" | "fr") => {
      createI18n(registeredNamespaces(), locale);
      return render(<AppNotices />);
    };

    it("shows the message of its error code, in the chosen language", async () => {
      showIn("fr");
      act(() => notify.error(new ApiError("wiki_slug_taken", 409, "/api/projects/prj_1/wiki-pages")));
      expect(await screen.findByText("Une autre page de ce wiki utilise ce slug.")).toBeTruthy();
    });

    it("keeps the request's own text for a code without a message", () => {
      showIn("ja");
      act(() => notify.error(new ApiError("brand_new_code", 400, "/api/x")));
      expect(screen.getByText("Request failed: /api/x (brand_new_code)")).toBeTruthy();
    });

    it("says a request reached no server, or failed on it, in the chosen language", async () => {
      showIn("en");
      act(() => notify.error(new ApiError("network_error", 0, "/api/tasks/t1")));
      expect(await screen.findByText("Could not reach the server. Check your connection and try again.")).toBeTruthy();
      act(() => notify.error(new ApiError("internal_error", 500, "/api/tasks/t1")));
      expect(await screen.findByText("Something went wrong on the server. Try again in a moment.")).toBeTruthy();
    });

    it("does not take a plain error's text for a code", () => {
      showIn("en");
      act(() => notify.error(new Error("forbidden")));
      expect(screen.getByText("forbidden")).toBeTruthy();
    });
  });
});
