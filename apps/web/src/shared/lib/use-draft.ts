import { useEffect, useRef, useState } from "react";
import { createDraftStorage, type Draft, discardDraft, loadDraft, writeEmergencyDraft } from "./draft-store";

const autosaveDelayMs = 600;
let sharedDrafts: ReturnType<typeof createDraftStorage> | null = null;
const drafts = () => (sharedDrafts ??= createDraftStorage());

/** What to do with a draft found on opening a form (see draftRecovery). */
type Recovery = "none" | "discard" | "offer" | "conflict";

/**
 * Keeps a form's unsaved input as a draft and offers it back on the next visit: to IndexedDB a moment after each
 * change, and to localStorage when the page is hidden or closed (see draft-store). Each form keeps its own mapping
 * between its values and a draft (`read`, and what it does with `restore()`'s draft).
 */
export function useDraft(options: {
  key: string;
  /** False while what the form starts with is still loading: a draft is compared with the right values. */
  ready?: boolean;
  /** What the form starts with, as a string: a draft is looked for again when it changes. */
  startsWith: string;
  /** Whether a found draft is offered back, or holds nothing new and goes. */
  recover(draft: Draft): Recovery;
  /** The draft of what the form holds now (null: nothing to keep). */
  read(): Draft | null;
  /** An autosave was written. */
  onSaved?(): void;
}) {
  const { key, ready = true, startsWith } = options;
  const [recovery, setRecovery] = useState<{ draft: Draft; conflict: boolean } | null>(null);
  const dirty = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const latest = useRef(options);
  useEffect(() => {
    latest.current = options;
  });

  // Offer back a draft left by a reload or a crash; drop drafts that hold nothing new.
  useEffect(() => {
    if (!ready) return;
    let cancelled = false;
    void loadDraft(drafts(), key).then((draft) => {
      if (cancelled || !draft) return;
      const state = latest.current.recover(draft);
      if (state === "discard") void discardDraft(drafts(), key);
      if (state === "offer" || state === "conflict") setRecovery({ draft, conflict: state === "conflict" });
    });
    return () => {
      cancelled = true;
    };
  }, [key, ready, startsWith]);

  const save = () => {
    const draft = latest.current.read();
    return draft ? drafts().put(draft) : Promise.resolve();
  };

  // A synchronous copy when the page is hidden or unloaded: IndexedDB writes may not finish then.
  useEffect(() => {
    const flush = () => {
      const draft = dirty.current ? latest.current.read() : null;
      if (draft) writeEmergencyDraft(draft);
    };
    const onVisibility = () => document.visibilityState === "hidden" && flush();
    window.addEventListener("pagehide", flush);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      window.removeEventListener("pagehide", flush);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  });
  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );

  return {
    recovery,
    /** After each change: saves the draft a moment later. */
    changed() {
      dirty.current = true;
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => {
        void save()
          .then(() => latest.current.onSaved?.())
          .catch(() => undefined);
      }, autosaveDelayMs);
    },
    /** Saves the draft now (before something that may lose the edit). */
    save,
    /** The offered draft, to load into the form; it stays saved until the form is saved or cleared. */
    restore(): Draft | null {
      if (!recovery) return null;
      dirty.current = true;
      setRecovery(null);
      return recovery.draft;
    },
    /** The offered draft is not wanted: it goes, and what is typed now is still kept. */
    dismiss() {
      setRecovery(null);
      void discardDraft(drafts(), key);
    },
    /** Saved or cancelled: the draft goes, and nothing is kept until the next change. */
    clear() {
      dirty.current = false;
      if (timer.current) clearTimeout(timer.current);
      setRecovery(null);
      void discardDraft(drafts(), key);
    },
  };
}
