import Link from "next/link";
import type { LocalDateTime } from "@/lib/activenet/types";
import { displayTitle, formatTimeRange, sessionWhen, startsLabel } from "@/lib/format";
import { iconFor, iconTint } from "@/models/activities";
import { audienceLabel, type Session } from "@/models/session";
import { DetailsLink } from "./DetailsPreview";
import { CardSpots, EnrollPanel } from "./EnrollPanel";
import { LinkPending } from "./LinkPending";
import styles from "./SessionCard.module.css";

/** One result. Time first and largest, centre second, then spots and Enroll for "enroll" sessions. */
export function SessionCard({
  session,
  centreHref,
  now,
}: {
  session: Session;
  /** Where the centre name goes: the list filtered to that centre. */
  centreHref: string;
  /** Toronto time when the page was rendered, for "On now" / "Starts in". */
  now: LocalDateTime;
}) {
  const title = displayTitle(session.title);
  const time = formatTimeRange(session.start, session.end);
  // shortcut: computed at render time, so it can be a few minutes stale if the page sits open; move to a client tick if users notice.
  const soon = startsLabel(session.start, session.end, now);
  const icon = iconFor(session.title);
  // Who it's for, like a registered program's ages (the popup has the City's exact ages).
  const ages = audienceLabel(session);
  return (
    <article className={styles.card} aria-label={`${title}, ${time}`}>
      {/* The time, then how you get in: a Drop-in pill, or live spots for enroll sessions
          (nothing on /library, where the tab says it). No Share here, so both fit one line
          on a phone even for the longest times; the details popup has Share. */}
      <div className={styles.status}>
        <p className={styles.time}>
          <time dateTime={session.start.replace(" ", "T")}>{time}</time>
        </p>
        {session.type === "dropin" && <p className={styles.dropIn}>Drop-in</p>}
        {session.type === "enroll" && <CardSpots activityId={session.activityId} />}
      </div>
      {soon && (
        <p className={styles.soon} data-tone={soon.tone}>
          {soon.text}
        </p>
      )}
      <h3 className={styles.title}>
        {icon && (
          <span aria-hidden="true" className={styles.icon} data-tint={iconTint(icon)}>
            {icon}
          </span>
        )}
        {/* One inline run, so the ages pill follows the name and a long name wraps around it.
            It used to share the time's row and drop under the room when the time was long. */}
        <span className={styles.name}>
          {/* Opens the details popup, which shows this card's name, time and place straight away. */}
          <DetailsLink
            preview={{
              href: `/activity/${session.activityId}?session=${session.id}`,
              type: session.type,
              title,
              when: sessionWhen(session.start, session.end, now.slice(0, 10)),
              where: session.facility
                ? `${session.centreName} · ${session.facility}`
                : session.centreName,
            }}
          >
            {title}
          </DetailsLink>
          {ages && (
            <>
              <span className="visually-hidden">, </span>
              <span className={styles.ages} data-tone={session.audience ?? undefined}>
                {ages}
              </span>
            </>
          )}
        </span>
      </h3>
      {/* No Add to calendar here: it's in the details popup, so the card stays uncluttered. */}
      <p className={styles.where}>
        <span aria-hidden="true">📍</span>
        {/* One column beside the pin, so every line (a wrapped name, the room) lines up. */}
        <span className={styles.whereText}>
          <Link
            className={styles.centre}
            href={centreHref}
            title={`Add ${session.centreName} to the filter`}
          >
            {session.centreName}
            <LinkPending />
          </Link>
          {/* The room on its own line under the centre's name, so it never splits after a "·". */}
          {session.facility && (
            <span className={styles.facility}>
              <span className="visually-hidden">, </span>
              {session.facility}
            </span>
          )}
        </span>
      </p>
      {session.type === "enroll" && (
        <EnrollPanel activityId={session.activityId} cityUrl={session.url} />
      )}
    </article>
  );
}
