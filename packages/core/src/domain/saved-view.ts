import { type Name, parseName, parseText } from "./values";
import { ApplicationError } from "./errors";

/** Where a saved view opens: the task list, the board, the calendar or the Gantt chart. */
export const savedViewLayouts = ["list", "board", "calendar", "gantt"] as const;
export type SavedViewLayout = (typeof savedViewLayouts)[number];

/**
 * The URL query a view keeps: the task pages' filters, search, sort and grouping, the calendar's month or week, and
 * the Gantt chart's scale.
 * Not the page number, the open task or anything kept in the browser.
 */
export const savedViewParams = [
  "filter",
  "assignee",
  "milestone",
  "category",
  "q",
  "sort",
  "dir",
  "group",
  "scale",
  "undated",
  "month",
  "week",
] as const;
export type SavedViewParam = (typeof savedViewParams)[number];

export const savedViewStateVersion = 1;

/** What a view keeps, versioned so that later versions can read (or refuse) older ones. */
export type SavedViewState = { version: number; params: Partial<Record<SavedViewParam, string>> };

/**
 * A named view of a project's tasks. `ownerUserId` is the person it belongs to, or null for one shared with
 * the project's members.
 */
export type SavedView = {
  id: string;
  projectId: string;
  ownerUserId: string | null;
  name: string;
  layout: SavedViewLayout;
  state: SavedViewState;
  position: number;
  createdByUserId: string | null;
  createdAt: string;
  updatedAt: string;
};

/** Who sees a view: its owner, or every member of the project when it is shared (no owner). */
export function isViewVisibleTo(view: Pick<SavedView, "ownerUserId">, userId: string): boolean {
  return view.ownerUserId === null || view.ownerUserId === userId;
}

/** The longest name a saved view takes. */
export const savedViewNameMaxLength = 60;

export function checkViewName(value: unknown): Name {
  return parseName(value, {
    field: "name",
    max: savedViewNameMaxLength,
    codes: { type: "view_name_required", required: "view_name_required", tooLong: "view_name_too_long" },
  });
}

export function checkViewLayout(value: unknown): SavedViewLayout {
  if (!(savedViewLayouts as readonly unknown[]).includes(value)) throw new ApplicationError("view_layout_invalid", 400);
  return value as SavedViewLayout;
}

/**
 * The state as stored: this version, only the known query names with short text values. Unknown names are left
 * out rather than refused, so a newer page can save what an older server keeps.
 */
export function checkViewState(value: unknown): SavedViewState {
  const input = (value ?? {}) as { version?: unknown; params?: unknown };
  if (input.version !== savedViewStateVersion || typeof input.params !== "object" || input.params === null) {
    throw new ApplicationError("view_state_invalid", 400);
  }
  const params: Partial<Record<SavedViewParam, string>> = {};
  for (const name of savedViewParams) {
    const param = (input.params as Record<string, unknown>)[name];
    if (param === undefined || param === null || param === "") continue;
    params[name] = parseText(param, {
      field: name,
      max: 200,
      codes: { type: "view_state_invalid", tooLong: "view_state_invalid", invalid: "view_state_invalid" },
    });
  }
  return { version: savedViewStateVersion, params };
}

/** A stored state, read back: one of an unknown version keeps its version (the page says it cannot open it). */
export function parseViewState(json: string): SavedViewState {
  try {
    const parsed = JSON.parse(json) as SavedViewState;
    if (parsed.version !== savedViewStateVersion) return { version: Number(parsed.version) || 0, params: {} };
    return checkViewState(parsed);
  } catch {
    return { version: 0, params: {} };
  }
}
