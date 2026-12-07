import { useSyncExternalStore } from "react";

export type Notice = { tone: "error" | "success"; text: string; id: number };

let current: Notice | null = null;
let nextId = 1;
const listeners = new Set<() => void>();

function publish(notice: Notice | null) {
  current = notice;
  for (const listener of listeners) listener();
}

/** One message at a time for the app's toast: an error, or the result of an action. */
export const notify = {
  error(error: unknown) {
    const text = error instanceof Error ? error.message : typeof error === "string" ? error : "";
    publish({ tone: "error", text, id: nextId++ });
  },
  success(text: string) {
    publish({ tone: "success", text, id: nextId++ });
  },
  clear() {
    publish(null);
  },
};

export function useNotice() {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => current,
  );
}
