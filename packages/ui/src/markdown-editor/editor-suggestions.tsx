import { $isCodeNode } from "@lexical/code";
import { useLexicalComposerContext } from "@lexical/react/LexicalComposerContext";
import { LexicalTypeaheadMenuPlugin, MenuOption, type MenuTextMatch } from "@lexical/react/LexicalTypeaheadMenuPlugin";
import {
  $getSelection,
  $isRangeSelection,
  $isTextNode,
  COMMAND_PRIORITY_HIGH,
  KEY_ENTER_COMMAND,
  KEY_TAB_COMMAND,
  type LexicalEditor,
  mergeRegister,
  type TextNode,
} from "lexical";
import { type ReactNode, type RefObject, useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { cn } from "../lib/cn";

/** One entry of a suggestion list. */
export type EditorSuggestion = {
  id: string;
  /** What it is called, e.g. a task's title or a person's name. */
  label: string;
  /** Shown before the label in a quieter type, e.g. a task's key. */
  hint?: string;
  /** Shown at the end, e.g. a task's status or a person's email. */
  detail?: string;
  /** An icon or avatar at the start. */
  leading?: ReactNode;
  /** What choosing it writes in place of what was typed (from the match's start to the caret), as typed text. */
  text: string;
};

/** Where a suggestion query starts in the text before the caret, and what is searched for. */
export type EditorSuggestionMatch = { start: number; query: string };

/**
 * A kind of suggestion the editor offers while writing (`#12` for tasks, `@name` for people). The editor knows
 * nothing of what is suggested: `match` says whether the text before the caret (in its line, up to the caret) is a
 * query, `onQueryChange` hears the query while the list is open (null when it closes), and `items` are what the app
 * gives for it. Not offered in code.
 */
export type EditorSuggestionSource = {
  /** The list's accessible name, e.g. "Tasks". */
  label: string;
  match(textBeforeCaret: string): EditorSuggestionMatch | null;
  onQueryChange?(query: string | null): void;
  items: readonly EditorSuggestion[];
  /** More may come (a search is under way): `pendingLabel` shows in place of `emptyLabel` while nothing is found. */
  pending?: boolean;
  emptyLabel: string;
  pendingLabel?: string;
};

class SuggestionOption extends MenuOption {
  readonly item: EditorSuggestion;
  constructor(item: EditorSuggestion) {
    super(item.id);
    this.item = item;
  }
}

/** Whether the caret is in code (inline or a block), where nothing is suggested. Read in the editor's state. */
function $caretInCode() {
  const selection = $getSelection();
  if (!$isRangeSelection(selection)) return false;
  const node = selection.anchor.getNode();
  return ($isTextNode(node) && node.hasFormat("code")) || $isCodeNode(node) || $isCodeNode(node.getParent());
}

/**
 * Writes `text` in place of the query, which ends at the caret. Lexical has split the query off its text into `node`,
 * measured by the query it last placed the menu for: typed fast (Enter right after a key), that can be a shorter or
 * longer one than the text now has. So the query is found again in the text up to the caret (the split's two
 * parts), and what is before it stays.
 */
function $replaceQuery(node: TextNode, text: string, source: EditorSuggestionSource) {
  const before = node.getPreviousSibling();
  const joined =
    $isTextNode(before) &&
    before.isSimpleText() &&
    before.getFormat() === node.getFormat() &&
    before.getStyle() === node.getStyle()
      ? before
      : null;
  const prior = joined?.getTextContent() ?? "";
  const typed = node.getTextContent();
  const start = source.match(prior + typed)?.start ?? prior.length;
  if (joined && start < prior.length) joined.setTextContent(prior.slice(0, start));
  node.setTextContent(typed.slice(0, Math.max(0, start - prior.length)) + text);
  node.selectEnd();
}

/**
 * Typing a query opens a list under the caret: ↑ ↓ move, Enter or Tab (or a click) choose, Escape closes it and
 * leaves the text. While an input method composes (Japanese, say), the list neither opens nor closes, and the Enter
 * that commits the composition chooses nothing.
 */
export function SuggestionPlugin(props: { source: EditorSuggestionSource }) {
  const [editor] = useLexicalComposerContext();
  const source = useRef(props.source);
  useEffect(() => {
    source.current = props.source;
  });
  const query = useRef<string | null>(null);
  const [open, setOpen] = useState(false);
  // Where Lexical puts the menu: its container is in the page from the start (an empty listbox), so it goes in a
  // node of the page's own that is hidden while nothing is offered.
  const [host] = useState(() => {
    if (typeof document === "undefined") return undefined;
    const element = document.createElement("div");
    element.hidden = true;
    return element;
  });
  useEffect(() => {
    if (!host) return;
    document.body.appendChild(host);
    return () => {
      host.parentNode?.removeChild(host);
    };
  }, [host]);

  const triggerFn = useCallback((text: string, current: LexicalEditor): MenuTextMatch | null => {
    if (current.isComposing() || $caretInCode()) return null;
    const match = source.current.match(text);
    if (!match) return null;
    query.current = match.query;
    const typed = text.slice(match.start);
    return { leadOffset: match.start, matchingString: typed, replaceableString: typed };
  }, []);

  const onQueryChange = useCallback(
    (matching: string | null) => {
      // Mid-composition the query is the input method's, not yet written: the list stays as it was.
      if (editor.isComposing()) return;
      source.current.onQueryChange?.(matching === null ? null : query.current);
    },
    [editor],
  );

  // The Enter (or Tab) that commits a composition is the input method's: on some browsers it reaches the editor
  // just after the composition ends (Safari sends it as key code 229). It must not choose. Nor does ⌘ Enter (Ctrl
  // Enter), which is left to the form (a comment box sends the comment).
  useEffect(() => {
    if (!open) return;
    const composing = (event: KeyboardEvent | null) =>
      Boolean(event && (event.isComposing || event.keyCode === 229)) || editor.isComposing();
    return mergeRegister(
      editor.registerCommand(
        KEY_ENTER_COMMAND,
        (event) => composing(event) || Boolean(event && (event.metaKey || event.ctrlKey)),
        COMMAND_PRIORITY_HIGH,
      ),
      editor.registerCommand(KEY_TAB_COMMAND, composing, COMMAND_PRIORITY_HIGH),
    );
  }, [editor, open]);

  const options = useMemo(() => props.source.items.map((item) => new SuggestionOption(item)), [props.source.items]);

  const onSelectOption = useCallback((option: SuggestionOption, node: TextNode | null, closeMenu: () => void) => {
    if (node) $replaceQuery(node, option.item.text, source.current);
    closeMenu();
  }, []);

  return (
    <LexicalTypeaheadMenuPlugin<SuggestionOption>
      triggerFn={triggerFn}
      onQueryChange={onQueryChange}
      onSelectOption={onSelectOption}
      options={options}
      anchorClassName="z-[60]"
      parent={host}
      onOpen={() => {
        host?.toggleAttribute("hidden", false);
        setOpen(true);
      }}
      onClose={() => {
        host?.toggleAttribute("hidden", true);
        setOpen(false);
        source.current.onQueryChange?.(null);
      }}
      menuRenderFn={(anchor, menu) =>
        anchor.current
          ? createPortal(
              <SuggestionList
                anchor={anchor}
                editor={editor}
                source={props.source}
                options={menu.options}
                selectedIndex={menu.selectedIndex}
                onHighlight={menu.setHighlightedIndex}
                onChoose={menu.selectOptionAndCleanUp}
              />,
              anchor.current,
            )
          : null
      }
    />
  );
}

function SuggestionList(props: {
  anchor: RefObject<HTMLElement | null>;
  editor: LexicalEditor;
  source: EditorSuggestionSource;
  options: SuggestionOption[];
  selectedIndex: number | null;
  onHighlight(index: number): void;
  onChoose(option: SuggestionOption): void;
}) {
  const { anchor, editor, source, options, selectedIndex } = props;
  const listId = useId();
  const optionId = (index: number) => `${listId}-${index}`;
  const active = selectedIndex !== null && selectedIndex >= 0 && selectedIndex < options.length ? selectedIndex : null;

  // The menu's container is Lexical's (a listbox named "Typeahead menu", which it marks when it places it, after
  // this renders): the list inside it is the listbox, named for what it lists, and the editor points at it and at the
  // highlighted option. Done once the commit's effects have all run.
  useEffect(() => {
    let cancelled = false;
    queueMicrotask(() => {
      if (cancelled) return;
      const container = anchor.current;
      container?.removeAttribute("role");
      container?.removeAttribute("aria-label");
      const root = editor.getRootElement();
      if (!root) return;
      root.setAttribute("aria-controls", listId);
      root.setAttribute("aria-autocomplete", "list");
      if (active === null) root.removeAttribute("aria-activedescendant");
      else root.setAttribute("aria-activedescendant", `${listId}-${active}`);
    });
    return () => {
      cancelled = true;
    };
  });
  useEffect(
    () => () => {
      const root = editor.getRootElement();
      root?.removeAttribute("aria-autocomplete");
      root?.removeAttribute("aria-activedescendant");
      if (root?.getAttribute("aria-controls") === listId) root.removeAttribute("aria-controls");
    },
    [editor, listId],
  );

  return (
    // A click on the list keeps the caret in the text.
    // oxlint-disable-next-line jsx-a11y/no-static-element-interactions
    <div
      className="w-80 max-w-[calc(100vw-16px)] overflow-hidden rounded-lg border border-line bg-surface shadow-panel motion-safe:animate-fade-in"
      onMouseDown={(event) => event.preventDefault()}
    >
      <ul
        id={listId}
        // oxlint-disable-next-line jsx-a11y/no-noninteractive-element-to-interactive-role, jsx-a11y/prefer-tag-over-role
        role="listbox"
        aria-label={source.label}
        className={cn("max-h-64 overflow-y-auto overscroll-contain p-1", options.length === 0 && "hidden")}
      >
        {options.map((option, index) => (
          // oxlint-disable-next-line jsx-a11y/click-events-have-key-events -- the keys are the editor's (↑ ↓ Enter).
          <li
            key={option.key}
            id={optionId(index)}
            ref={option.setRefElement}
            // oxlint-disable-next-line jsx-a11y/no-noninteractive-element-to-interactive-role, jsx-a11y/prefer-tag-over-role
            role="option"
            tabIndex={-1}
            aria-selected={index === active}
            className={cn(
              "flex min-h-9 cursor-pointer items-center gap-2 rounded-md px-2 text-base text-fg [&_svg]:size-4 [&_svg]:shrink-0",
              index === active && "bg-muted",
            )}
            onMouseEnter={() => props.onHighlight(index)}
            onClick={() => {
              props.onHighlight(index);
              props.onChoose(option);
            }}
          >
            {option.item.leading}
            {option.item.hint && <span className="shrink-0 font-mono text-sm text-fg-subtle">{option.item.hint}</span>}
            <span className="min-w-0 flex-1 truncate">{option.item.label}</span>
            {option.item.detail && (
              <span className="shrink-0 truncate text-sm text-fg-subtle">{option.item.detail}</span>
            )}
          </li>
        ))}
      </ul>
      {options.length === 0 && (
        <output className="block px-3 py-2.5 text-sm text-fg-subtle">
          {source.pending ? (source.pendingLabel ?? source.emptyLabel) : source.emptyLabel}
        </output>
      )}
    </div>
  );
}
