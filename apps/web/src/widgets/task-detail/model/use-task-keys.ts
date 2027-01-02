import { useEffect, useRef } from "react";
import { isPageShortcut } from "@/shared/lib";

/**
 * One-letter keys for the task shown (E edit, J next, K previous), unless a field, a menu or a dialog has the keys.
 * A key with no action is left alone.
 */
export function useTaskKeys(enabled: boolean, actions: Partial<Record<"e" | "j" | "k", () => void>>) {
  const current = useRef(actions);
  useEffect(() => {
    current.current = actions;
  });
  useEffect(() => {
    if (!enabled) return;
    const onKeyDown = (event: KeyboardEvent) => {
      const action = current.current[event.key as "e" | "j" | "k"];
      if (!action || !isPageShortcut(event)) return;
      event.preventDefault();
      action();
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [enabled]);
}
