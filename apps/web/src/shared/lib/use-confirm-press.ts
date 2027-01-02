import { useState } from "react";

/**
 * A delete that takes two presses of its button, for rows of a list: the first press arms the row's button (`armed`
 * is its id, for the button's danger look and the warning beside the list), the second runs the action. Leaving the
 * button disarms it.
 */
export function useConfirmPress() {
  const [armed, setArmed] = useState<string | null>(null);
  return {
    armed,
    /** The handlers of the button of `id`; `run` is what its second press does. */
    press: (id: string, run: () => void) => ({
      onBlur: () => setArmed((current) => (current === id ? null : current)),
      onClick: () => {
        if (armed !== id) return setArmed(id);
        setArmed(null);
        run();
      },
    }),
  };
}
