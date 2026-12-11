"use client";

import { formatCheckedAt } from "@/lib/format";
import { openingsText, type Spaces } from "@/models/availability";
import { useState, type ReactNode, type Ref } from "react";
import type { AvailabilityEntry } from "./AvailabilityProvider";
import { PEOPLE_ICON, TextIcon } from "./ButtonIcon";
import styles from "./EnrollPanel.module.css";

/**
 * "👥 12 openings" in green, amber or red (grey when unknown); also a registered program's.
 * `quiet`: a drop-in's capacity, a size rather than a live count, so plain text in a see-through fill.
 */
export function SpotsPill({
  level,
  quiet = false,
  live,
  entrance = false,
  children,
}: {
  level: "open" | "few" | "full" | "unknown";
  quiet?: boolean;
  /**
   * A live count, as of `checkedAt`: a ring goes out from the pill each time it's checked,
   * and the fill flashes when the check `changed` it. Only the ring is keyed, so the ↻
   * inside keeps focus.
   */
  live?: { checkedAt: string; changed: boolean };
  /** A count that came with the page (a registered program's): one halo as it appears, not a live check. */
  entrance?: boolean;
  children: ReactNode;
}) {
  return (
    <span
      className={`${styles.level} ${styles[level]}${quiet ? ` ${styles.quiet}` : ""}${live || entrance ? ` ${styles.live}` : ""}`}
    >
      {live && (
        <span
          key={live.checkedAt}
          className={`${styles.ring}${live.changed ? ` ${styles.changed}` : ""}`}
          aria-hidden="true"
        />
      )}
      {!live && entrance && <span className={`${styles.ring} ${styles.once}`} aria-hidden="true" />}
      <TextIcon d={PEOPLE_ICON} />
      {children}
    </span>
  );
}

/**
 * "(👥 49 openings ↻)": a pill coloured by level (but always spelled out) with a quiet
 * refresh inside, beside a card's time and in the details popup. When it was checked
 * is in the refresh button's name and tooltip, not on screen.
 */
export function SpotsLeft({
  entry,
  onRefresh,
  refreshState,
  ref,
}: {
  entry: AvailabilityEntry;
  onRefresh: () => void;
  refreshState: string | undefined;
  ref?: Ref<HTMLParagraphElement>;
}) {
  const spotsClass = `${styles.spots} ${styles.compact}`;
  // The count last shown, to flash the pill when a check changes it (not on the first one).
  const count = entry.phase === "ready" ? spacesKey(entry.status.spaces) : undefined;
  const [shown, setShown] = useState(count);
  const [changedAt, setChangedAt] = useState<string>();
  if (count !== shown) {
    setShown(count);
    if (shown !== undefined && count !== undefined && entry.phase === "ready") {
      setChangedAt(entry.status.checkedAt);
    }
  }

  if (entry.phase === "error") {
    return (
      <p ref={ref} className={`${spotsClass} ${styles.error}`} role="status">
        {entry.message}
      </p>
    );
  }
  if (entry.phase !== "ready") {
    return (
      <p ref={ref} className={spotsClass} aria-busy="true">
        {/* Animated only while the lookup is in flight, not while off screen and idle. */}
        <span className={`${styles.skeleton}${entry.phase === "loading" ? " shimmer" : ""}`} />
        <span className="visually-hidden">Checking spots left…</span>
      </p>
    );
  }

  const { spaces, checkedAt } = entry.status;
  const label =
    spaces.level === "full"
      ? "Full"
      : spaces.level === "unknown"
        ? (spaces.text ?? "Spots unknown")
        : // "49 openings": a card's top row is tight, and the colour and ↻ say it's live.
          openingsText(spaces.count);
  const refreshing = refreshState === "";
  const checked = formatCheckedAt(checkedAt);
  const refreshButton = (
    <button
      type="button"
      className={styles.refresh}
      onClick={onRefresh}
      disabled={refreshing}
      aria-label={`Refresh spots left, checked ${checked}`}
      title={`Checked ${checked}${refreshState ? `. ${refreshState}` : ""}. Refresh`}
    >
      {/* An icon, not the ↻ character: a glyph's box isn't square, so it wobbled as it spun. */}
      <svg
        viewBox="0 0 24 24"
        width="14"
        height="14"
        aria-hidden="true"
        className={refreshing ? styles.spinning : undefined}
      >
        <path
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          // An open circle with the arrowhead on its end, a clear gap before the start.
          d="M20 12a8 8 0 1 1-5.5-7.6M11.6 1.6l3 2.8-3.2 2.6"
        />
      </svg>
    </button>
  );

  return (
    <p ref={ref} className={spotsClass} role="status" aria-live="polite">
      <SpotsPill level={spaces.level} live={{ checkedAt, changed: changedAt === checkedAt }}>
        {label}
        {refreshButton}
      </SpotsPill>
      {/* A failed refresh: said, and in the button's tooltip, but no room to show it. */}
      {refreshState && <span className="visually-hidden">{refreshState}</span>}
    </p>
  );
}

/** What a pill shows for these spaces, to tell when a check changed it. */
function spacesKey(spaces: Spaces): string {
  return "count" in spaces ? `${spaces.level}:${spaces.count}` : `unknown:${spaces.text}`;
}
