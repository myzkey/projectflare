// @vitest-environment jsdom

import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createI18n, registeredNamespaces } from "@/shared/i18n";
import { notify, useNotice } from "../apps/web/src/shared/lib/notify";
import { useCopyText } from "../apps/web/src/shared/lib/use-copy-text";

const clipboard = (value: unknown) => Object.defineProperty(navigator, "clipboard", { value, configurable: true });

describe("useCopyText", () => {
  // createI18n makes its instance the one react-i18next uses, so no provider is needed here.
  beforeEach(() => void createI18n(registeredNamespaces(), "en"));
  afterEach(() => {
    act(() => notify.clear());
    cleanup();
  });

  const copy = (...args: Parameters<ReturnType<typeof useCopyText>>) => {
    const { result } = renderHook(() => ({ copyText: useCopyText(), notice: useNotice() }));
    act(() => result.current.copyText(...args));
    return result;
  };

  it("copies the text and says so", async () => {
    const writeText = vi.fn(async () => undefined);
    clipboard({ writeText });
    const result = copy("https://example.test/tasks/1", "Link copied");
    await waitFor(() => expect(result.current.notice).toMatchObject({ tone: "success", text: "Link copied" }));
    expect(writeText).toHaveBeenCalledWith("https://example.test/tasks/1");
  });

  it("says a refused copy could not be made, not that it was", async () => {
    clipboard({ writeText: vi.fn(async () => Promise.reject(new DOMException("Write permission denied."))) });
    const result = copy("secret", "Copied.");
    await waitFor(() => expect(result.current.notice).toMatchObject({ tone: "error", text: "Could not copy" }));
  });

  it("says so too on a page with no clipboard, in the caller's words when it has some", async () => {
    clipboard(undefined);
    const result = copy("# Report", "Copied the Markdown", "Could not copy. Use the download instead");
    await waitFor(() =>
      expect(result.current.notice).toMatchObject({ tone: "error", text: "Could not copy. Use the download instead" }),
    );
  });
});
