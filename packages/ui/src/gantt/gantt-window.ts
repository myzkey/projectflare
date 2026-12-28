/**
 * Long charts draw only the rows near the scrolled view: this many pixels above and below it, with the scroll
 * position rounded to `scrollStep` so that scrolling redraws every few rows rather than on every pixel.
 */
export const overscan = 480;
export const scrollStep = 160;

/** Each row's offset from the top of the list, given the rows' heights in order, and the list's whole height. */
export function offsetsOf(heights: readonly number[]): { tops: number[]; total: number } {
  const tops: number[] = [];
  let total = 0;
  for (const height of heights) {
    tops.push(total);
    total += height;
  }
  return { tops, total };
}

/**
 * Which rows of a long chart to draw: those that meet the scrolled view, plus `overscan` pixels above and below,
 * so that scrolling a little does not show blank rows. `tops` and `heights` are each row's offset and height in
 * the chart's body, in order. Returns the half-open range [start, end) of row indexes.
 */
export function windowRows(
  tops: readonly number[],
  heights: readonly number[],
  view: { top: number; height: number },
  overscan: number,
): { start: number; end: number } {
  const from = view.top - overscan;
  const to = view.top + view.height + overscan;
  // The first row whose bottom is below `from`.
  let low = 0;
  let high = tops.length;
  while (low < high) {
    const middle = (low + high) >> 1;
    if ((tops[middle] ?? 0) + (heights[middle] ?? 0) <= from) low = middle + 1;
    else high = middle;
  }
  const start = low;
  // The first row whose top is at or below `to`.
  high = tops.length;
  while (low < high) {
    const middle = (low + high) >> 1;
    if ((tops[middle] ?? 0) < to) low = middle + 1;
    else high = middle;
  }
  return { start, end: Math.max(start, low) };
}

/**
 * The rows to draw, in order: the `range` plus `keep` (e.g. the row being dragged or holding the focus, which must
 * not disappear when it is scrolled away), each followed by the gap to the next one, in pixels.
 */
export function rowsToDraw(
  tops: readonly number[],
  heights: readonly number[],
  range: { start: number; end: number },
  keep: readonly number[] = [],
): { indexes: number[]; before: number; gaps: number[] } {
  const chosen = new Set<number>();
  for (let index = range.start; index < range.end; index++) chosen.add(index);
  for (const index of keep) if (index >= 0 && index < tops.length) chosen.add(index);
  const indexes = [...chosen].sort((a, b) => a - b);
  const bottom = (index: number) => (tops[index] ?? 0) + (heights[index] ?? 0);
  const total = tops.length ? bottom(tops.length - 1) : 0;
  const gaps = indexes.map((index, position) => {
    const next = indexes[position + 1];
    return (next === undefined ? total : (tops[next] ?? 0)) - bottom(index);
  });
  return { indexes, before: indexes.length ? (tops[indexes[0] as number] ?? 0) : total, gaps };
}
