/**
 * Text output of server data. What the server sends (a project's name, a user's name) is shown on one line with its
 * control characters replaced, so a name cannot move the cursor, clear the screen or fake other lines of the output.
 */

// C0 and C1 controls, DEL, and the bidirectional overrides that reorder what a terminal shows.
// oxlint-disable-next-line no-control-regex -- matching control characters is the point
const unsafe = /[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/g;

export function plain(value: unknown): string {
  if (value === null || value === undefined) return "";
  return String(value).replace(unsafe, "�");
}

// Characters a terminal shows two columns wide: East Asian wide and fullwidth forms, and most emoji.
const wide =
  /[\u1100-\u115f\u2e80-\u303e\u3041-\u33ff\u3400-\u4dbf\u4e00-\u9fff\ua000-\ua4cf\uac00-\ud7a3\uf900-\ufaff\ufe30-\ufe4f\uff00-\uff60\uffe0-\uffe6\u{1f300}-\u{1f64f}\u{1f900}-\u{1faff}\u{20000}-\u{3fffd}]/u;

/** How many columns a terminal gives the text: two for a wide character, one for any other. */
export function displayWidth(text: string): number {
  let width = 0;
  for (const character of text) width += wide.test(character) ? 2 : 1;
  return width;
}

/** Columns separated by two spaces, the header first; the last column is not padded. */
export function formatTable(header: readonly string[], rows: readonly (readonly unknown[])[]): string {
  const cells = [header.map(plain), ...rows.map((row) => row.map(plain))];
  const widths = header.map((_, column) => Math.max(...cells.map((row) => displayWidth(row[column] ?? ""))));
  return cells
    .map((row) =>
      row
        .map((cell, column) =>
          column === row.length - 1 ? cell : cell + " ".repeat((widths[column] ?? 0) - displayWidth(cell)),
        )
        .join("  ")
        .trimEnd(),
    )
    .join("\n");
}

/** One "Label:   text" row of a view, the text starting at column `width`; the text is written as given. */
export function labelled(label: string, text: string, width: number): string {
  return `${`${label}:`.padEnd(width)}${text}`;
}

/** A "Label:   value" row of server data: made safe to print, and "-" when there is none. */
export function fieldRow(label: string, value: unknown, width: number): string {
  return labelled(label, plain(value === null || value === undefined || value === "" ? "-" : value), width);
}

/** A text of several lines from the server (Markdown, a comment), line by line: tabs as four spaces, made safe. */
export function bodyLines(text: string): string[] {
  return text.split(/\r?\n/).map((line) => plain(line.replaceAll("\t", "    ")));
}
