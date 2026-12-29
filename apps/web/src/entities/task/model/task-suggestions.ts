import type { Task } from "@/shared/api";

/** How many tasks a suggestion list shows. */
const taskSuggestionLimit = 8;

const fold = (text: string) => text.normalize("NFKC").toLocaleLowerCase();

/**
 * The tasks a reference being written (`#12`, `#login`, `PF-`) suggests, from `tasks` (those of the project it names,
 * each with its number): digits are the start of a task's number (`#12` gives 12, 120, 121…, lowest first); other
 * text is part of the title, in any language and case (titles starting with it first); nothing gives the newest.
 */
export function matchTaskSuggestions(tasks: readonly Task[], query: string, limit = taskSuggestionLimit): Task[] {
  const numbered = tasks.filter((task): task is Task & { number: number } => typeof task.number === "number");
  const newestFirst = (a: { number: number }, b: { number: number }) => b.number - a.number;
  const text = fold(query.trim());
  if (!text) return numbered.sort(newestFirst).slice(0, limit);
  if (/^[0-9]+$/.test(text)) {
    return numbered
      .filter((task) => String(task.number).startsWith(text))
      .sort((a, b) => a.number - b.number)
      .slice(0, limit);
  }
  return numbered
    .map((task) => ({ task, at: fold(task.title).indexOf(text) }))
    .filter(({ at }) => at !== -1)
    .sort((a, b) => Number(a.at !== 0) - Number(b.at !== 0) || newestFirst(a.task, b.task))
    .slice(0, limit)
    .map(({ task }) => task);
}
