import type { Locator, Page } from "@playwright/test";

/** The first bytes of a PNG: enough for the upload, which checks the type and not the picture. */
const pngBytes = Buffer.from([137, 80, 78, 71]);

/** A small PNG for `setInputFiles`. */
export function pngFile(name: string) {
  return { name, mimeType: "image/png", buffer: pngBytes };
}

/** Pastes a PNG into `target` as the clipboard would, then waits for its upload. */
export async function pasteMedia(page: Page, target: Locator, filename: string) {
  await target.focus();
  await target.evaluate((element, name) => {
    const dataTransfer = new DataTransfer();
    dataTransfer.items.add(new File([Uint8Array.from([137, 80, 78, 71])], name, { type: "image/png" }));
    const event = new Event("paste", { bubbles: true, cancelable: true });
    Object.defineProperty(event, "clipboardData", { value: dataTransfer });
    element.dispatchEvent(event);
  }, filename);
  await page.waitForLoadState("networkidle");
}
