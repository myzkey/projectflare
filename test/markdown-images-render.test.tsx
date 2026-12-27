// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { ImageViewerLabels } from "../packages/ui/src/image-viewer/image-viewer";
import { MarkdownView } from "../packages/ui/src/markdown-view/markdown-view";

afterEach(cleanup);

describe("images in Markdown", () => {
  it("loads the app's own images at once", () => {
    const own = `${window.location.origin}/api/attachments/att_1/content`;
    const { container } = render(
      <MarkdownView markdown={`![diagram](/api/attachments/att_2/content) ![shot](${own})`} />,
    );
    expect([...container.querySelectorAll("img")].map((img) => img.getAttribute("src"))).toEqual([
      "/api/attachments/att_2/content",
      own,
    ]);
    expect(screen.queryByRole("button", { name: "Load external image" })).toBeNull();
  });

  it("does not load an image from another site until asked, and then only that one", () => {
    const { container } = render(
      <MarkdownView
        markdown={
          "![x](https://tracker.example/p.png?id=1)\n\n![](//other.example/q.png)\n\n![ok](/api/attachments/a/content)"
        }
      />,
    );
    expect([...container.querySelectorAll("img")].map((img) => img.getAttribute("src"))).toEqual([
      "/api/attachments/a/content",
    ]);
    expect(screen.getByRole("link", { name: "tracker.example" }).getAttribute("href")).toBe(
      "https://tracker.example/p.png?id=1",
    );
    expect(screen.getByRole("link", { name: "other.example" }).getAttribute("rel")).toContain("noreferrer");

    const buttons = screen.getAllByRole("button", { name: "Load external image" });
    expect(buttons).toHaveLength(2);
    fireEvent.click(buttons[0]!);
    const loaded = container.querySelector('img[src="https://tracker.example/p.png?id=1"]');
    expect(loaded?.getAttribute("referrerpolicy")).toBe("no-referrer");
    expect(container.querySelector('img[src="//other.example/q.png"]')).toBeNull();
    expect(screen.getAllByRole("button", { name: "Load external image" })).toHaveLength(1);
  });

  it("uses the words it is given", () => {
    render(
      <ImageViewerLabels
        enlarge="拡大"
        close="閉じる"
        openOriginal="開く"
        download="保存"
        copy="コピー"
        loadExternal="外部の画像を読み込む"
        externalNotLoaded="外部の画像は読み込まれていません"
      >
        <MarkdownView markdown="![](https://tracker.example/p.png)" />
      </ImageViewerLabels>,
    );
    expect(screen.getByRole("button", { name: "外部の画像を読み込む" })).toBeTruthy();
    expect(screen.getByText("外部の画像は読み込まれていません:")).toBeTruthy();
  });
});
