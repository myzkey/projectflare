/**
 * What jsdom leaves out and the Markdown editor needs, installed on import (import it before the editor's code, so
 * Lexical sees it when it loads): `InputEvent.getTargetRanges`, by which Lexical knows it gets `beforeinput` (so text
 * typed with userEvent goes in as a browser's does); and for the suggestion menu, which Lexical places against the
 * caret's box and keeps placed as the editor resizes, an empty box for a range and a ResizeObserver that never reports.
 */
if (typeof InputEvent !== "undefined" && !("getTargetRanges" in InputEvent.prototype)) {
  (InputEvent.prototype as unknown as { getTargetRanges(): StaticRange[] }).getTargetRanges = () => [];
}
if (typeof Range !== "undefined" && !Range.prototype.getBoundingClientRect) {
  Range.prototype.getBoundingClientRect = () => new DOMRect();
}
if (typeof Element !== "undefined" && !Element.prototype.scrollIntoView) {
  Element.prototype.scrollIntoView = () => {};
}
if (!("ResizeObserver" in globalThis)) {
  globalThis.ResizeObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
}
