// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DateField } from "../packages/ui/src/date-field/date-field";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const labels = {
  today: "Today",
  tomorrow: "Tomorrow",
  nextMonday: "Next Monday",
  clear: "No due date",
  previousMonth: "Previous month",
  nextMonth: "Next month",
  input: "12/25 or 2026-12-25",
};

function Field() {
  const [value, setValue] = useState<string | null>("2026-06-12");
  return (
    <DateField label="Due" value={value} onChange={setValue} display={value ?? "None"} locale="en" labels={labels} />
  );
}

/** The field's button sits at `top` until `move` is called. */
function placeButton() {
  let top = 100;
  vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(
    () => ({ top, left: 40, bottom: top + 28, right: 200, width: 160, height: 28, x: 40, y: top }) as DOMRect,
  );
  return { move: () => (top += 120) };
}

describe("the date field's calendar and a scroll behind it", () => {
  it("stays open when a scroll leaves the field where it was, as when content loads above it", () => {
    placeButton();
    render(<Field />);
    fireEvent.click(screen.getByRole("button", { name: "Due" }));
    expect(screen.getByRole("dialog", { name: "Due" })).toBeTruthy();

    fireEvent.scroll(document.body);

    expect(screen.getByRole("dialog", { name: "Due" })).toBeTruthy();
  });

  it("closes when a scroll moves the field away from the calendar", () => {
    const button = placeButton();
    render(<Field />);
    fireEvent.click(screen.getByRole("button", { name: "Due" }));
    expect(screen.getByRole("dialog", { name: "Due" })).toBeTruthy();

    button.move();
    fireEvent.scroll(document.body);

    expect(screen.queryByRole("dialog", { name: "Due" })).toBeNull();
  });
});
