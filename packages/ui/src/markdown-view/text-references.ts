/**
 * A remark plugin, written by hand: the references the app finds in plain text (task references such as #12 and
 * PF-3) become link nodes marked with `data-reference` (their text), which MarkdownView hands to the app to render.
 * Apart from the renderer, so it can be tested on a syntax tree alone.
 */

/** A reference in a run of text: where it starts and its text, as the app's `find` gives it. */
export type TextReferenceMatch = { index: number; text: string };

/** The few fields of mdast nodes the plugin reads and writes. */
export type MarkdownNode = {
  type: string;
  value?: string;
  url?: string;
  title?: string | null;
  children?: MarkdownNode[];
  data?: { hProperties?: Record<string, string> };
};

/**
 * Nodes whose text is never a reference: code, links and their text, link definitions, images, raw HTML (and with
 * them autolinks, which remark-gfm made links before this runs). Headings are text: their ids come from the text as
 * written, which a reference keeps.
 */
const skipped = new Set([
  "code",
  "inlineCode",
  "link",
  "linkReference",
  "definition",
  "image",
  "imageReference",
  "html",
]);

function split(value: string, find: (text: string) => TextReferenceMatch[], found: string[]): MarkdownNode[] | null {
  const matches = find(value);
  if (!matches.length) return null;
  const nodes: MarkdownNode[] = [];
  let at = 0;
  for (const { index, text } of matches) {
    // A match the finder placed wrongly (not the text at its index, or overlapping) is left as text.
    if (index < at || value.slice(index, index + text.length) !== text) continue;
    if (index > at) nodes.push({ type: "text", value: value.slice(at, index) });
    nodes.push({
      type: "link",
      url: "",
      title: null,
      children: [{ type: "text", value: text }],
      // `data-reference` on the element: MarkdownView renders it through the app.
      data: { hProperties: { dataReference: text } },
    });
    found.push(text);
    at = index + text.length;
  }
  if (at < value.length) nodes.push({ type: "text", value: value.slice(at) });
  return nodes;
}

/** Replaces references in the tree's text in place; `found` receives each reference's text, in document order. */
export function markTextReferences(
  tree: MarkdownNode,
  find: (text: string) => TextReferenceMatch[],
  found: string[] = [],
): string[] {
  const visit = (node: MarkdownNode) => {
    if (!node.children || skipped.has(node.type)) return;
    const children: MarkdownNode[] = [];
    for (const child of node.children) {
      const replaced = child.type === "text" && child.value ? split(child.value, find, found) : null;
      if (replaced) children.push(...replaced);
      else {
        visit(child);
        children.push(child);
      }
    }
    node.children = children;
  };
  visit(tree);
  return found;
}

/** The plugin, for react-markdown's `remarkPlugins`: `[remarkTextReferences, { find, found }]`. */
export function remarkTextReferences(options: { find(text: string): TextReferenceMatch[]; found?: string[] }) {
  return (tree: MarkdownNode) => {
    markTextReferences(tree, options.find, options.found);
  };
}
