import { invalid, parseText, type Text } from "./values";

export type TaskComment = {
  id: string;
  task_id: string;
  author_user_id: string | null;
  author_name?: string | null;
  body: string;
  created_at: string;
  updated_at: string;
};

export type TaskDependency = {
  task_id: string;
  depends_on_task_id: string;
  task_title?: string;
  depends_on_title?: string;
  created_at: string;
};

/** The longest comment, in characters, however it is written (the app, the API, MCP, GitHub). */
export const commentBodyLimit = 100_000;

/**
 * A comment's text as sent, however it is written: trimmed Text of at most 100,000 characters, not blank
 * (`comment_body_required`; not a string `invalid_field`).
 */
export function parseCommentBody(value: unknown, field = "body"): Text {
  if (value === undefined || value === null) invalid("comment_body_required", field);
  if (typeof value !== "string") invalid("invalid_field", field);
  const body = parseText(value.trim(), { field, max: commentBodyLimit });
  if (!body) invalid("comment_body_required", field);
  return body;
}
