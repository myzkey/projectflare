// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { MarkdownEditor } from "../packages/ui/src";

afterEach(cleanup);

describe("MarkdownEditor while its code loads", () => {
  it("keeps the header, with what was typed and opened in it, when the editor arrives", async () => {
    const page = (placeholder: string) => (
      <form>
        <MarkdownEditor
          name="body"
          variant="document"
          placeholder={placeholder}
          ariaLabel="Body"
          header={
            <details>
              <summary>Advanced settings</summary>
              <input aria-label="slug" name="slug" defaultValue="saved" />
            </details>
          }
        />
      </form>
    );
    const { rerender } = render(page("Body"));
    // The stand-in is drawn first (the editor's code loads lazily).
    expect(screen.queryByRole("button", { name: "Heading" })).toBeNull();
    const slug = screen.getByLabelText("slug") as HTMLInputElement;
    const details = slug.closest("details") as HTMLDetailsElement;
    details.open = true;
    fireEvent.change(slug, { target: { value: "typed-early" } });
    slug.focus();

    await screen.findByRole("button", { name: "Heading" });
    expect(screen.getByLabelText("slug")).toBe(slug);
    expect(slug.value).toBe("typed-early");
    expect(details.open).toBe(true);
    expect(document.activeElement).toBe(slug);
    // The header is in the editor's form, so it is still sent with it.
    expect(new FormData(slug.form as HTMLFormElement).get("slug")).toBe("typed-early");
    expect(document.querySelectorAll('input[name="slug"]')).toHaveLength(1);

    // Drawn again by its page once the code is in, the editor shown stays: drawn anew, it would lose what was typed.
    const editor = screen.getByRole("textbox", { name: "Body" });
    rerender(page("Write"));
    expect(screen.getByRole("textbox", { name: "Body" })).toBe(editor);
  });
});
