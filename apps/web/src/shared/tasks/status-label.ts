import { dictionaries, type Messages, type TaskStatusDefinition } from "@projectflare/admin";

/**
 * The name to show for a status. Built-in statuses still carrying their default English name
 * are shown in the reader's language; names a team chose are shown as they are.
 */
export function statusLabel(status: TaskStatusDefinition, messages: Messages) {
  const builtIn = (dictionaries.en.status as Record<string, string>)[status.id];
  const localized = (messages.status as Record<string, string>)[status.id];
  if (!status.name || (builtIn && status.name === builtIn)) return localized ?? status.name;
  return status.name;
}
