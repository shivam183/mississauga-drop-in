import type { SessionType } from "@/models/session";
import styles from "./TypeBadge.module.css";

/** A session's type, or "program" for a registered program on /registered. */
export type BadgeType = SessionType | "program";

export const TYPE_LABEL: Record<BadgeType, string> = {
  dropin: "Drop-in",
  library: "Library",
  enroll: "Enroll online",
  program: "Registered",
};

/** In the popup, and at the top right of drop-in and library cards (`className` sets the size there). */
export function TypeBadge({ type, className }: { type: BadgeType; className?: string }) {
  return (
    <span className={[styles.badge, styles[type], className].filter(Boolean).join(" ")}>
      {TYPE_LABEL[type]}
    </span>
  );
}
