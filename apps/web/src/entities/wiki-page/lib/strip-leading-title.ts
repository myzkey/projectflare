const normalize = (text: string) => text.replace(/\s+/g, " ").trim().toLowerCase();

const isBlank = (char: string | undefined) => char === " " || char === "\t";

/**
 * The text of an ATX H1 ("# Title", "# Title #"), or null when the line is not one. Parsed with plain loops, in
 * time linear in the line: a regex with a lazy group before optional trailing parts backtracks quadratically on long
 * runs of spaces, and a body can be 1,000,000 characters.
 */
function atxHeadingText(line: string): string | null {
  let start = 0;
  while (start < 3 && line[start] === " ") start += 1;
  if (line[start] !== "#" || !isBlank(line[start + 1])) return null;
  // Line breaks other than \n (which the split removed) end no heading.
  if (/[\r\u2028\u2029]/.test(line)) return null;
  start += 1;
  while (isBlank(line[start])) start += 1;
  let end = line.length;
  while (end > start && isBlank(line[end - 1])) end -= 1;
  // An optional closing run of "#", after a space or tab, and the spaces before it.
  let hashes = end;
  while (hashes > start && line[hashes - 1] === "#") hashes -= 1;
  if (hashes < end && hashes > start && isBlank(line[hashes - 1])) {
    end = hashes;
    while (end > start && isBlank(line[end - 1])) end -= 1;
  }
  return line.slice(start, end);
}

/**
 * Drops the body's opening H1 when it repeats the page title, which the page already shows.
 * Both "# Title" and "Title\n=====" count. Anything else, including an H1 with another text, is kept as is.
 * The view uses it for display; the editor edits the body without that line, so the next save drops it.
 */
export function stripLeadingTitle(markdown: string, title: string): string {
  const lines = markdown.split(/\r?\n/);
  let first = 0;
  while (first < lines.length && !lines[first].trim()) first += 1;
  const line = lines[first] ?? "";
  const atx = atxHeadingText(line);
  const setext = atx === null && line.trim() && /^ {0,3}=+[ \t]*$/.test(lines[first + 1] ?? "");
  const heading = atx ?? (setext ? line : null);
  if (heading === null || !normalize(title) || normalize(heading) !== normalize(title)) return markdown;
  const rest = lines.slice(first + (setext ? 2 : 1));
  while (rest.length && !rest[0].trim()) rest.shift();
  return rest.join("\n");
}
