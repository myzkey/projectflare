import { type ComponentType, createElement, lazy, useState } from "react";

/**
 * A component whose code loads when it is first shown (React.lazy), which does not wait once its code is in. React.lazy
 * alone waits (suspends) the first time it is shown even when the code was loaded ahead, and React then holds back
 * what comes after its stand-in by up to 300 ms (Suspense's throttle), effects included. Render it in a Suspense.
 */
export function lazyComponent<Props extends object>(load: () => Promise<ComponentType<Props>>) {
  let loaded: ComponentType<Props> | null = null;
  const settle = () =>
    load().then((component) => {
      loaded = component;
      return component;
    });
  const Lazy = lazy(async () => ({ default: await settle() }));
  /** Starts loading the code now; resolves to nothing (a test hook would call a function it resolves to). */
  const preload = async () => {
    await settle();
  };
  function Component(props: Props) {
    // Chosen once where it is shown, so a shown one is never swapped for the other (which would mount it anew and
    // lose its state, such as what was typed in the editor).
    const [ready] = useState(() => loaded);
    return createElement(ready ?? Lazy, props);
  }
  return { Component, preload };
}
