"use client";

import {
  createContext,
  useContext,
  useEffect,
  useId,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { CloseIcon } from "./CloseIcon";
import styles from "./Search.module.css";
import { useSwipeToClose } from "./useSwipeToClose";

/** Below 900px the filters are a bottom sheet (same breakpoint as the CSS). */
const SIDEBAR = "(min-width: 900px)";
const isSheet = () => !matchMedia(SIDEBAR).matches;

const CloseSheet = createContext<() => void>(() => {});

/**
 * Makes everything on the page but `keep` (siblings) inert, so Tab and screen readers stay
 * inside. The sheet sits deep in the page, so it's the siblings of each of its ancestors.
 * Returns the undo.
 */
function inertAround(...keep: (Element | null)[]): () => void {
  const changed: Element[] = [];
  for (let el = keep[0]; el && el !== document.body; el = el.parentElement) {
    for (const sibling of el.parentElement?.children ?? []) {
      if (sibling === el || keep.includes(sibling) || sibling.hasAttribute("inert")) continue;
      sibling.setAttribute("inert", "");
      changed.push(sibling);
    }
  }
  return () => changed.forEach((el) => el.removeAttribute("inert"));
}

/** Closes the sheet the caller is in (the form's "Show 82 sessions"). */
export function useCloseSheet(): () => void {
  return useContext(CloseSheet);
}

/**
 * On phones the filter form sits in a bottom sheet behind a "Filters"
 * button; from 900px wide it's always shown as a sidebar (see the CSS).
 */
export function FilterSheet({
  activeCount,
  children,
}: {
  activeCount: number;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const id = useId();
  const sheet = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const backdrop = useRef<HTMLDivElement>(null);
  const selectOpen = useRef(false);
  const swallowTap = useRef(false);

  const close = () => setOpen(false); // the effect below puts focus back on the button

  // Swipe down on the handle/title to close, or on the form when it's scrolled to
  // the top, like the details popup (the desktop sidebar is never "open").
  const { drag, grab } = useSwipeToClose(close, {
    enabled: open,
    scrollArea: { root: sheet, selector: `.${styles.sheet}`, when: () => open && isSheet() },
  });

  useEffect(() => {
    if (!open) return;
    // Focus the sheet, not its first field: focusing the centre box would pop
    // up the phone's keyboard. Keyboards and screen readers still start inside.
    sheet.current?.focus();
    const undoInert = inertAround(sheet.current, backdrop.current);
    const opener = button.current;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !event.defaultPrevented) close();
    };
    document.addEventListener("keydown", onKey);
    // Turned or widened into the sidebar layout: nothing to be stuck behind.
    const wide = matchMedia(SIDEBAR);
    wide.addEventListener("change", close);
    return () => {
      document.removeEventListener("keydown", onKey);
      wide.removeEventListener("change", close);
      undoInert(); // first: an inert button can't take focus
      opener?.focus();
    };
  }, [open]);

  return (
    <>
      <button
        ref={button}
        type="button"
        className={styles.filtersButton}
        aria-label={activeCount > 0 ? `Filters (${activeCount} on)` : "Filters"}
        title="Filters"
        aria-expanded={open}
        aria-controls={id}
        onClick={() => setOpen((o) => !o)}
      >
        <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true" focusable="false">
          <path
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            d="M4 6h16M7 12h10M10 18h4"
          />
        </svg>
        {activeCount > 0 && (
          <span className={styles.badge} aria-hidden="true">
            {activeCount}
          </span>
        )}
      </button>
      {open && (
        <div
          ref={backdrop}
          className={styles.backdrop}
          aria-hidden="true"
          // A tap outside while a dropdown is open only closes that dropdown.
          onPointerDown={() => {
            swallowTap.current =
              selectOpen.current ||
              !!sheet.current?.querySelector('[role="combobox"][aria-expanded="true"]');
          }}
          onClick={() => {
            if (swallowTap.current) swallowTap.current = false;
            else close();
          }}
        />
      )}
      <div
        ref={sheet}
        id={id}
        className={styles.sheet}
        data-open={open}
        // Track whether a native <select> list is showing (opened by mouse or touch).
        onMouseDownCapture={(event) => {
          if ((event.target as HTMLElement).tagName === "SELECT") selectOpen.current = true;
        }}
        onChangeCapture={() => (selectOpen.current = false)}
        onBlurCapture={() => (selectOpen.current = false)}
        data-dragging={drag !== null && drag > 0}
        style={drag ? { transform: `translateY(${drag}px)` } : undefined}
        role="region"
        aria-label="Filters"
        tabIndex={-1}
      >
        <div className={styles.grab} {...grab}>
          <div className={styles.handle} aria-hidden="true" />
          <h2 className={styles.sheetTitle}>Filters</h2>
          <button
            type="button"
            className={styles.sheetClose}
            onClick={close}
            aria-label="Close filters"
            title="Close filters"
          >
            <CloseIcon />
          </button>
        </div>
        <CloseSheet.Provider value={close}>{children}</CloseSheet.Provider>
      </div>
    </>
  );
}
