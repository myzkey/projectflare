/**
 * Whether a plain key press is for the page's own shortcuts (E, J, K, C…): no modifier, not typed into a field,
 * a menu or a dialog, and no dialog open.
 */
export function isPageShortcut(event: KeyboardEvent) {
  if (event.metaKey || event.ctrlKey || event.altKey || event.defaultPrevented) return false;
  const target = event.target as HTMLElement | null;
  if (
    target?.closest?.("input, textarea, select, [contenteditable='true'], [role='menu'], [role='dialog'][aria-modal]")
  ) {
    return false;
  }
  return !document.querySelector("[aria-modal='true'], dialog[open]");
}
