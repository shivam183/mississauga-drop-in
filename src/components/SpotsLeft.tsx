"use client";

import { formatCheckedAt } from "@/lib/format";
import { spotsLeftText } from "@/models/availability";
import type { ReactNode } from "react";
import type { AvailabilityEntry } from "./AvailabilityProvider";
import styles from "./EnrollPanel.module.css";

/** "● 12 spots left" in green, amber or red (grey when unknown); also a registered program's. */
export function SpotsPill({
  level,
  children,
}: {
  level: "open" | "few" | "full" | "unknown";
  children: ReactNode;
}) {
  return (
    <span className={`${styles.level} ${styles[level]}`}>
      <span aria-hidden="true" className={styles.dot} />
      {children}
    </span>
  );
}

/**
 * "(● 12 spots left)   as of 3:42 pm ↻": a pill coloured by level (but always
 * spelled out), then when it was checked and a quiet refresh, on one row.
 */
export function SpotsLeft({
  entry,
  onRefresh,
  refreshState,
}: {
  entry: AvailabilityEntry;
  onRefresh: () => void;
  refreshState: string | undefined;
}) {
  if (entry.phase === "error") {
    return (
      <p className={`${styles.spots} ${styles.error}`} role="status">
        {entry.message}
      </p>
    );
  }
  if (entry.phase !== "ready") {
    return (
      <p className={styles.spots} aria-busy="true">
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
        : spotsLeftText(spaces.count);
  const refreshing = refreshState === "";

  return (
    <p className={styles.spots} role="status" aria-live="polite">
      <SpotsPill level={spaces.level}>{label}</SpotsPill>
      <span className={styles.asOf}>
        <span className="visually-hidden">, </span>as of {formatCheckedAt(checkedAt)}
      </span>
      <button
        type="button"
        className={styles.refresh}
        onClick={onRefresh}
        disabled={refreshing}
        aria-label="Refresh spots left"
        title="Refresh spots left"
      >
        {/* An icon, not the ↻ character: a glyph's box isn't square, so it wobbled as it spun. */}
        <svg
          viewBox="0 0 24 24"
          width="18"
          height="18"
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
      {refreshState && <span className={styles.refreshError}>{refreshState}</span>}
    </p>
  );
}
