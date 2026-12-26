// @vitest-environment jsdom

import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { useRef } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SidebarTips } from "../packages/ui/src/app-shell/sidebar-tips";
import { HoverCard } from "../packages/ui/src/hover-card/hover-card";

describe("HoverCard", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });

  const renderCard = () =>
    render(
      <HoverCard content={<p>Receives webhooks</p>}>
        <a href="/tasks/1">Accept webhooks</a>
      </HoverCard>,
    );
  const anchor = () => screen.getByRole("link").parentElement as HTMLElement;

  it("shows after a mouse rests on the item, and goes when it leaves", () => {
    renderCard();
    fireEvent.pointerEnter(anchor(), { pointerType: "mouse" });
    expect(screen.queryByRole("tooltip")).toBeNull();
    act(() => vi.advanceTimersByTime(500));
    expect(screen.getByRole("tooltip").textContent).toBe("Receives webhooks");
    expect(anchor().getAttribute("aria-describedby")).toBe(screen.getByRole("tooltip").id);

    fireEvent.pointerLeave(anchor());
    act(() => vi.advanceTimersByTime(100));
    expect(screen.queryByRole("tooltip")).toBeNull();
  });

  it("stays away for touch, for a pointer that only passes over, and once the item is pressed", () => {
    renderCard();
    fireEvent.pointerEnter(anchor(), { pointerType: "touch" });
    act(() => vi.advanceTimersByTime(500));
    expect(screen.queryByRole("tooltip")).toBeNull();

    fireEvent.pointerEnter(anchor(), { pointerType: "mouse" });
    act(() => vi.advanceTimersByTime(200));
    fireEvent.pointerLeave(anchor());
    act(() => vi.advanceTimersByTime(500));
    expect(screen.queryByRole("tooltip")).toBeNull();

    fireEvent.pointerEnter(anchor(), { pointerType: "mouse" });
    fireEvent.pointerDown(anchor());
    act(() => vi.advanceTimersByTime(500));
    expect(screen.queryByRole("tooltip")).toBeNull();
  });
});

describe("SidebarTips", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });

  function Sidebar() {
    const ref = useRef<HTMLElement | null>(null);
    return (
      <aside ref={ref}>
        <button type="button" data-tip="My tasks">
          <span className="sr-only">My tasks</span>
        </button>
        <button type="button" data-tip="Inbox">
          <span className="sr-only">Inbox</span>
        </button>
        <SidebarTips sidebar={ref} />
      </aside>
    );
  }
  const tip = () => document.querySelector("body > div[aria-hidden]")?.textContent ?? null;

  it("names an icon in the narrow sidebar after a short rest, the next one at once, and goes on leaving", () => {
    render(<Sidebar />);
    const [first, second] = screen.getAllByRole("button");
    fireEvent.pointerOver(first, { pointerType: "mouse" });
    expect(tip()).toBeNull();
    act(() => vi.advanceTimersByTime(350));
    expect(tip()).toBe("My tasks");

    fireEvent.pointerOut(first, { pointerType: "mouse", relatedTarget: second });
    fireEvent.pointerOver(second, { pointerType: "mouse" });
    expect(tip()).toBe("Inbox");

    fireEvent.pointerOut(second, { pointerType: "mouse", relatedTarget: document.body });
    expect(tip()).toBeNull();
  });

  it("stays away for touch", () => {
    render(<Sidebar />);
    fireEvent.pointerOver(screen.getAllByRole("button")[0], { pointerType: "touch" });
    act(() => vi.advanceTimersByTime(350));
    expect(tip()).toBeNull();
  });
});
