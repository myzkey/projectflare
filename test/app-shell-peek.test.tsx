// @vitest-environment jsdom

// The rail peeking open (AppShell, useRailPeek). jsdom has no layout: the sidebar measures 0px wide, so it counts as
// the rail; what it looks like when open is checked by e2e/sidebar-peek.spec.ts.
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AppShell, NavItem, NavMenu } from "../packages/ui/src/app-shell/app-shell";
import { peekCloseDelay, peekOpenDelay } from "../packages/ui/src/app-shell/use-rail-peek";

function stubHover(canHover: boolean) {
  vi.stubGlobal(
    "matchMedia",
    vi.fn((query: string) => ({
      matches: canHover && query.includes("hover: hover"),
      media: query,
      addEventListener() {},
      removeEventListener() {},
    })),
  );
}

function renderShell() {
  render(
    <AppShell
      brand={<span>ProjectFlare</span>}
      nav={
        <NavMenu label="Main">
          <NavItem label="My tasks" active={false} onClick={() => {}} />
          <NavItem label="Inbox" active={false} onClick={() => {}} />
        </NavMenu>
      }
    >
      <button type="button">In the page</button>
    </AppShell>,
  );
  const sidebar = document.querySelector("aside") as HTMLElement;
  const shell = sidebar.parentElement as HTMLElement;
  return { sidebar, peeking: () => shell.hasAttribute("data-peek") };
}

describe("AppShell rail peek", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    stubHover(true);
  });
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("opens after the mouse rests on the rail, and closes when it leaves", () => {
    const { sidebar, peeking } = renderShell();
    fireEvent.pointerEnter(sidebar, { pointerType: "mouse" });
    act(() => vi.advanceTimersByTime(peekOpenDelay - 50));
    expect(peeking()).toBe(false);
    act(() => vi.advanceTimersByTime(50));
    expect(peeking()).toBe(true);

    fireEvent.pointerLeave(sidebar, { pointerType: "mouse" });
    expect(peeking()).toBe(true);
    act(() => vi.advanceTimersByTime(peekCloseDelay));
    expect(peeking()).toBe(false);
  });

  it("does not open for a mouse that only passes over, and stays open when it comes back at once", () => {
    const { sidebar, peeking } = renderShell();
    fireEvent.pointerEnter(sidebar, { pointerType: "mouse" });
    act(() => vi.advanceTimersByTime(peekOpenDelay / 2));
    fireEvent.pointerLeave(sidebar, { pointerType: "mouse" });
    act(() => vi.advanceTimersByTime(peekOpenDelay * 2));
    expect(peeking()).toBe(false);

    fireEvent.pointerEnter(sidebar, { pointerType: "mouse" });
    act(() => vi.advanceTimersByTime(peekOpenDelay));
    fireEvent.pointerLeave(sidebar, { pointerType: "mouse" });
    fireEvent.pointerEnter(sidebar, { pointerType: "mouse" });
    act(() => vi.advanceTimersByTime(peekCloseDelay * 2));
    expect(peeking()).toBe(true);
  });

  it("keeps the rail for touch, and on screens that cannot hover", () => {
    const { sidebar, peeking } = renderShell();
    fireEvent.pointerEnter(sidebar, { pointerType: "touch" });
    act(() => vi.advanceTimersByTime(peekOpenDelay * 2));
    expect(peeking()).toBe(false);

    cleanup();
    stubHover(false);
    const other = renderShell();
    fireEvent.pointerEnter(other.sidebar, { pointerType: "mouse" });
    act(() => vi.advanceTimersByTime(peekOpenDelay * 2));
    expect(other.peeking()).toBe(false);
  });

  it("opens when the keyboard focus moves into the rail, and closes when it leaves", () => {
    const { peeking } = renderShell();
    act(() => screen.getByRole("button", { name: "My tasks" }).focus());
    expect(peeking()).toBe(true);

    act(() => screen.getByRole("button", { name: "Inbox" }).focus());
    expect(peeking()).toBe(true);

    act(() => screen.getByRole("button", { name: "In the page" }).focus());
    expect(peeking()).toBe(false);
  });

  it("closes with Escape, and stays closed until the focus has left", () => {
    const { peeking } = renderShell();
    act(() => screen.getByRole("button", { name: "My tasks" }).focus());
    expect(peeking()).toBe(true);
    fireEvent.keyDown(document.activeElement as Element, { key: "Escape" });
    expect(peeking()).toBe(false);

    act(() => screen.getByRole("button", { name: "Inbox" }).focus());
    expect(peeking()).toBe(false);

    act(() => screen.getByRole("button", { name: "In the page" }).focus());
    act(() => screen.getByRole("button", { name: "My tasks" }).focus());
    expect(peeking()).toBe(true);
  });

  it("closes with Escape after opening under the mouse", () => {
    const { sidebar, peeking } = renderShell();
    fireEvent.pointerEnter(sidebar, { pointerType: "mouse" });
    act(() => vi.advanceTimersByTime(peekOpenDelay));
    expect(peeking()).toBe(true);
    fireEvent.keyDown(document, { key: "Escape" });
    expect(peeking()).toBe(false);
  });
});
