"use client";

import { useSyncExternalStore } from "react";
import type { LocalDateTime } from "@/lib/activenet/types";
import { toTorontoLocal } from "@/lib/dates";
import { startsLabel } from "@/lib/format";

// One clock for every label on the page: it ticks on the minute, and as soon as the page is
// looked at again (phones stop timers in the background). It only runs while a label shows.
let now: LocalDateTime | null = null;
let timer: ReturnType<typeof setTimeout> | undefined;
const listeners = new Set<() => void>();

function tick() {
  clearTimeout(timer);
  now = toTorontoLocal(new Date());
  timer = setTimeout(tick, 60_000 - (Date.now() % 60_000));
  listeners.forEach((listener) => listener());
}

const onVisible = () => {
  if (document.visibilityState === "visible") tick();
};

function subscribe(listener: () => void) {
  listeners.add(listener);
  if (listeners.size === 1) {
    tick();
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("pageshow", onVisible); // Back to a page the browser kept
  }
  return () => {
    listeners.delete(listener);
    if (listeners.size > 0) return;
    clearTimeout(timer);
    document.removeEventListener("visibilitychange", onVisible);
    window.removeEventListener("pageshow", onVisible);
    now = null;
  };
}

/** "Starts in 12 min", "Just started", "On now", then "Ended", kept right while the page is open. */
export function StartsLabel({
  start,
  end,
  renderedAt,
  className,
  dot = false,
}: {
  start: LocalDateTime;
  end: LocalDateTime;
  /** Toronto time when the server made the page: what shows until the clock runs. */
  renderedAt: LocalDateTime;
  className: string;
  /** The live dot before "On now". */
  dot?: boolean;
}) {
  const at =
    useSyncExternalStore(
      subscribe,
      () => now,
      () => null,
    ) ?? renderedAt;
  // Sessions that are over aren't in a new list; this one was still on when the page was made.
  const label = end <= at ? { text: "Ended", tone: "over" } : startsLabel(start, end, at);
  if (!label) return null;
  return (
    <p className={className} data-tone={label.tone}>
      {dot && label.tone === "now" && <span className="live-dot" aria-hidden="true" />}
      {label.text}
    </p>
  );
}
