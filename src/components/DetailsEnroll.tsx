"use client";

import { useRef, type ReactNode } from "react";
import styles from "./ActivityDetails.module.css";
import { useAvailability } from "./AvailabilityProvider";
import { EnrollButton } from "./EnrollButton";
import { enrollButtonProps } from "./EnrollPanel";
import { SpotsLeft } from "./SpotsLeft";

// The details popup splits EnrollPanel in two: spots in the session box, the
// button in the pinned bar. Both read the same store entry, which the
// provider requests once per session (and the card behind may already have).

export function DetailsSpots({
  activityId,
  className,
}: {
  activityId: number;
  className?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const { entry, refresh, refreshState } = useAvailability(activityId, ref);
  return (
    <div ref={ref} className={className}>
      <SpotsLeft entry={entry} onRefresh={refresh} refreshState={refreshState} />
    </div>
  );
}

export function DetailsEnrollButton({
  activityId,
  cityUrl,
  whenFull,
}: {
  activityId: number;
  cityUrl: string | null;
  /** Shown once the session turns out to be full, with or without a waitlist. */
  whenFull?: ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const { entry } = useAvailability(activityId, ref);
  const props = enrollButtonProps(entry);
  const full = props.state?.state === "full" || props.state?.state === "waitlist";
  return (
    <div ref={ref} className={styles.enroll}>
      <EnrollButton
        {...props}
        cityUrl={cityUrl}
        reminderHref={`/activity/${activityId}/reminder`}
      />
      {full && whenFull}
    </div>
  );
}
