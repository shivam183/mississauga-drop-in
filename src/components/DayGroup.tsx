import { Fragment, type ReactNode } from "react";
import type { LocalDateTime } from "@/lib/activenet/types";
import Link from "next/link";
import { formatDayHeading, weekday } from "@/lib/format";
import { dayParts, type PageDay, type TimeOfDay } from "@/models/filters";
import type { Session } from "@/models/session";
import { CardSkeleton } from "./CardSkeleton";
import { DayDetails } from "./DayDetails";
import styles from "./DayGroup.module.css";
import { JumpLink } from "./JumpLink";
import { LinkPending } from "./LinkPending";
import { SessionCard } from "./SessionCard";

const PART_LABEL: Record<TimeOfDay, string> = {
  morning: "Morning",
  afternoon: "Afternoon",
  evening: "Evening",
};

/** The id of a part of a day's heading, for links to it. */
export const partId = (date: string, part: TimeOfDay) => `${date}-${part}`;

/** Today's sessions well under way, folded into one row (see foldOnNow). */
export interface OnNow {
  count: number;
  /** The row's cards when it's open, else null. */
  sessions: Session[] | null;
  /** The same page with the row opened or closed. */
  href: string;
}

/**
 * Sessions for one day under a sticky "Today · Sat Nov 14" heading. Tapping the
 * heading collapses the day; a collapsed day comes from the server with no cards.
 */
export function DayGroup({
  group,
  now,
  onNow,
  nameParts,
  jumps = [],
  more,
}: {
  group: PageDay;
  /** Toronto time, "YYYY-MM-DD HH:mm:ss". */
  now: LocalDateTime;
  onNow?: OnNow;
  /** Head each part of the day "Morning", "Afternoon", "Evening". */
  nameParts: boolean;
  /** The day's parts, each part's heading linking to the others. */
  jumps?: { part: TimeOfDay; href: string }[];
  /** Under the last card, when the day has sessions that aren't shown: a link to more of them. */
  more?: ReactNode;
}) {
  const today = now.slice(0, 10);
  const id = `day-${group.date}`;
  // "Today · Sat Nov 14" -> "Today" and "Sat Nov 14": the first part is styled, the text stays the same.
  const label = formatDayHeading(group.date, today);
  const sep = label.indexOf(" · ");
  const lead = sep < 0 ? null : label.slice(0, sep);
  const date = sep < 0 ? label : label.slice(sep + 3);
  const weekend = [0, 6].includes(weekday(group.date));
  const band = lead === "Today" ? styles.today : weekend ? styles.weekend : "";
  const parts = dayParts(group.sessions);
  // The open on-now cards would run into the first part without its name.
  const named = nameParts || !!onNow?.sessions;
  return (
    <section className={styles.group} aria-labelledby={id}>
      <DayDetails
        date={group.date}
        collapsed={group.collapsed}
        summaryClassName={`${styles.heading} ${band}`}
        summary={
          <>
            <h2 id={id} className={styles.title}>
              {weekend && !lead && (
                // Decoration: the date already says Sat or Sun. One pill per heading: Today or
                // Tomorrow wins, and the amber band still marks the weekend.
                <span className={`${styles.pill} ${styles.weekendPill}`} aria-hidden="true">
                  Weekend
                </span>
              )}
              {lead && (
                <>
                  <span className={styles.pill}>{lead}</span>
                  {/* Read as "Today · Sat Nov 14", as before; the pill stands in for the dot on screen. */}
                  <span className="visually-hidden"> · </span>
                </>
              )}
              {date}
            </h2>
            <span className={styles.chevron} aria-hidden="true" />
          </>
        }
      >
        {group.collapsed ? (
          // Hidden while collapsed; shows only if the day is reopened, until its cards arrive.
          <div role="status" aria-busy="true">
            <span className="visually-hidden">Loading…</span>
            <CardSkeleton button />
            <CardSkeleton />
          </div>
        ) : (
          <>
            {onNow && (
              <>
                <h3 className={styles.onNowRow}>
                  {/* A link, not a <details>: the server sends its cards only once it's open. */}
                  <Link
                    href={onNow.href}
                    scroll={false}
                    prefetch={false}
                    aria-expanded={!!onNow.sessions}
                    className={styles.onNow}
                  >
                    <span>
                      <span className="live-dot" data-pulse="" aria-hidden="true" />
                      {onNow.count} sessions on now
                    </span>
                    <span className={styles.toggle}>
                      <LinkPending />
                      {onNow.sessions ? "Hide" : "Show"}
                      <span className={styles.chevron} aria-hidden="true" />
                    </span>
                  </Link>
                </h3>
                {onNow.sessions && <Cards sessions={onNow.sessions} now={now} heading="h4" />}
              </>
            )}
            {parts.map(({ part, sessions }) => (
              <Fragment key={part}>
                {named && (
                  <div className={styles.part}>
                    <h3 id={partId(group.date, part)} tabIndex={-1}>
                      {PART_LABEL[part]}
                    </h3>
                    {jumps.map(({ part: other, href }, i) => {
                      if (other === part) return null;
                      const up = i < jumps.findIndex((jump) => jump.part === part);
                      return (
                        <JumpLink key={other} href={href}>
                          <LinkPending />
                          <span className="visually-hidden">Jump to </span>
                          {PART_LABEL[other]} <span aria-hidden="true">{up ? "↑" : "↓"}</span>
                        </JumpLink>
                      );
                    })}
                  </div>
                )}
                <Cards sessions={sessions} now={now} heading={named ? "h4" : "h3"} />
              </Fragment>
            ))}
            {more}
          </>
        )}
      </DayDetails>
    </section>
  );
}

function Cards({
  sessions,
  now,
  heading,
}: {
  sessions: Session[];
  now: LocalDateTime;
  heading: "h3" | "h4";
}) {
  return (
    <ol className={styles.list}>
      {sessions.map((session) => (
        <li key={session.id}>
          <SessionCard session={session} now={now} heading={heading} />
        </li>
      ))}
    </ol>
  );
}
