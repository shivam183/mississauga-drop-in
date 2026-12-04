"use client";

import { formatCheckedAt } from "@/lib/format";
import { spotsLeftText } from "@/models/availability";
import type { ReactNode, Ref } from "react";
import type { AvailabilityEntry } from "./AvailabilityProvider";
import styles from "./EnrollPanel.module.css";

/**
 * "● 12 spots left" in green, amber or red (grey when unknown); also a registered program's.
 * `icon` (an emoji) takes the dot's place where the count isn't live.
 */
export function SpotsPill({
  level,
  icon,
  children,
}: {
  level: "open" | "few" | "full" | "unknown";
  icon?: string;
  children: ReactNode;
}) {
  return (
    <span className={`${styles.level} ${styles[level]}${icon ? ` ${styles.withIcon}` : ""}`}>
      {icon ? (
        <span aria-hidden="true">{icon} </span>
      ) : (
        <span aria-hidden="true" className={styles.dot} />
      )}
      {children}
    </span>
  );
}

/**
 * "(● 49 spots ↻)": a pill coloured by level (but always spelled out) with a quiet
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
        : // "49 spots": a card's top row is tight, and the colour and ↻ say it's live.
          spotsLeftText(spaces.count).replace(/ left$/, "");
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
      <span className={`${styles.level} ${styles[spaces.level]}`}>
        <span aria-hidden="true" className={styles.dot} />
        {label}
        {refreshButton}
      </span>
      {/* A failed refresh: said, and in the button's tooltip, but no room to show it. */}
      {refreshState && <span className="visually-hidden">{refreshState}</span>}
    </p>
  );
}
